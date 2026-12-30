import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

/**
 * What runs in bash: the owner's scripts and the steps of the workflow, against stand-ins for
 * gcloud, age and gh. They prove the order and the decisions, not what the real ones answer.
 */

const fileHere = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const read = (name: string) => readFileSync(fileHere(name), "utf8");

let scratch: string;
let bin: string;
beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "sportime-backup-"));
  bin = join(scratch, "bin");
  mkdirSync(bin);
  standIn("sleep", "");
});
afterEach(() => rmSync(scratch, { recursive: true }));

function standIn(name: string, script: string) {
  writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${script}\n`);
  chmodSync(join(bin, name), 0o755);
}

function bash(args: string[], env: Record<string, string> = {}) {
  const { status, stdout, stderr } = spawnSync("bash", args, {
    encoding: "utf8",
    env: { HOME: scratch, PATH: `${bin}:${process.env.PATH}`, ...env },
  });
  return { status, stdout, stderr };
}

describe("setup.sh", () => {
  const ACCOUNT = "serviceAccount:backup-reader@sportime-4dc6e.iam.gserviceaccount.com";
  const READS = { role: "roles/datastore.viewer", member: ACCOUNT };
  const actsAs = (id: string) => ({
    role: "roles/iam.workloadIdentityUser",
    member: `principalSet://iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/github-backups/attribute.repository_id/${id}`,
  });
  const OTHER = { role: "roles/owner", member: "user:ana@example.com" };
  const CLEAN = { project: [OTHER], actAs: [] };

  const statePath = () => join(scratch, "state.json");
  const state = () => JSON.parse(readFileSync(statePath(), "utf8")) as Record<string, unknown>;
  const change = (changes: object) =>
    writeFileSync(statePath(), JSON.stringify({ ...state(), ...changes }));
  const log = () => readFileSync(join(scratch, "log"), "utf8");
  const changesMade = () =>
    log()
      .split("\n")
      .filter((line) => /(create|delete|update|enable|binding)/.test(line));
  const setup = (...args: string[]) => {
    writeFileSync(join(scratch, "log"), "");
    return bash([fileHere("setup.sh"), ...args], {
      STATE: statePath(),
      LOG: join(scratch, "log"),
    });
  };

  beforeEach(() => {
    standIn("gcloud", `exec '${process.execPath}' '${fileHere("fakeGcloud.ts")}' "$@"`);
    writeFileSync(statePath(), JSON.stringify(CLEAN));
  });

  it("lets in only the main branch of the private repository, by name and id, only to read", () => {
    const { status, stdout } = setup("77");
    expect(status).toBe(0);
    expect((state().condition as string).split(" && ").toSorted()).toEqual([
      "assertion.ref == 'refs/heads/main'",
      "assertion.repository == 'Goncar29/sportime-backups'",
      "assertion.repository_id == '77'",
      "assertion.repository_visibility == 'private'",
    ]);
    expect(state()).toMatchObject({
      pool: "ACTIVE",
      provider: "ACTIVE",
      account: true,
      project: [OTHER, READS],
      actAs: [actsAs("77")],
    });
    // Everything it gives, wherever it is written.
    const roles = new Set(read("setup.sh").match(/roles\/[\w.]+/g));
    expect([...roles].toSorted()).toEqual([
      "roles/datastore.viewer",
      "roles/iam.workloadIdentityUser",
    ]);
    expect(log()).not.toContain("keys");
    expect(stdout).toContain(
      "projects/123/locations/global/workloadIdentityPools/github-backups/providers/github",
    );
  });

  it("can be run again, and with another id leaves only the new one", () => {
    setup("77");
    expect(setup("88").status).toBe(0);
    expect(state().condition).toContain("repository_id == '88'");
    expect(state().actAs).toEqual([actsAs("88")]);
  });

  it("stops when the account can do more than read", () => {
    setup("77");
    change({ project: [READS, { role: "roles/editor", member: ACCOUNT }] });
    const { status, stderr, stdout } = setup("77");
    expect(status).toBe(1);
    expect(stderr).toContain("roles/editor");
    expect(stdout).not.toContain("Done");
  });

  it("--remove takes it all away, checks it, and set-up works after it", () => {
    setup("77");
    const { status, stdout } = setup("--remove");
    expect(status).toBe(0);
    expect(stdout).toContain("Done, and checked: nothing is left that can read the database.");
    expect(state()).toMatchObject({
      pool: "DELETED",
      provider: "DELETED",
      account: false,
      project: [OTHER],
    });
    expect(setup("--remove").status).toBe(0);
    expect(setup("77").status).toBe(0);
    expect(state()).toMatchObject({ pool: "ACTIVE", provider: "ACTIVE", project: [OTHER, READS] });
  });

  it("--remove also takes away what an account already deleted by hand left behind", () => {
    const member = `deleted:${ACCOUNT}?uid=5`;
    change({ project: [OTHER, { role: READS.role, member }] });
    expect(setup("--remove").status).toBe(0);
    expect(state().project).toEqual([OTHER]);
  });

  it("--remove fails when something is still there", () => {
    setup("77");
    change({ stuck: true });
    const { status, stdout, stderr } = setup("--remove");
    expect(status).toBe(1);
    expect(stdout).not.toContain("Done");
    expect(stderr).toContain("Still there: its permission to read");
  });

  const LISTS = [
    "projects get-iam-policy",
    "iam service-accounts list",
    "iam workload-identity-pools list",
    "iam workload-identity-pools providers list",
  ];
  it.each(LISTS)("does not take a failure of `%s` for having none", (broken) => {
    setup("77");
    const before = { ...state(), broken };
    for (const args of [["77"], ["--remove"]]) {
      change(before);
      const { status, stdout, stderr } = setup(...args);
      expect(status).toBe(1);
      expect(stderr).toContain("PERMISSION_DENIED");
      expect(stdout).not.toContain("Done");
      // It never tries to make what it could not see.
      expect(changesMade().join("\n")).not.toMatch(/ create| undelete/);
    }
  });

  it("refuses anything but an id or --remove, before asking Google", () => {
    for (const args of [[], [""], ["abc"], ["0"], ["1", "2"], ["--remove", "1"]]) {
      expect(setup(...args).status).toBe(1);
      expect(log()).toBe("");
    }
  });
});

describe("newKey.sh", () => {
  const folder = () => join(scratch, "sportime-keys");
  const PUBLIC = "age1fake";
  const newKey = (broken = "") => bash([fileHere("newKey.sh")], { BROKEN: broken });

  beforeEach(() => {
    // The first word of BROKEN that matches makes that use of age fail.
    standIn(
      "age-keygen",
      `if [[ "$1" == "-y" ]]; then
         grep -q "^AGE-SECRET-KEY-FAKE$" || { echo "age-keygen: no key" >&2; exit 1; }
         [[ "$BROKEN" == "wrong-public" ]] && echo "age1other" || echo "${PUBLIC}"
       else
         echo "Public key: ${PUBLIC}" >&2
         [[ "$BROKEN" == "keygen" ]] && exit 1
         echo "AGE-SECRET-KEY-FAKE"
       fi`,
    );
    standIn(
      "age",
      `case "$1" in
         -p) echo "LOCKED"; [[ "$BROKEN" == "passphrase" ]] && { echo "age: passphrases didn't match" >&2; exit 1; }; cat ;;
         -r) echo "TO $2"; cat ;;
         -d) if [[ "$2" == "-i" ]]; then
               read -r _ to; grep -q AGE-SECRET-KEY-FAKE "$3" && [[ "$to" == "${PUBLIC}" ]] || exit 1
               if [[ "$BROKEN" == "wrong-word" ]]; then cat >/dev/null; echo "other"; else cat; fi
             else
               [[ "$BROKEN" == "open" ]] && { echo "age: incorrect passphrase" >&2; exit 1; }; tail -n +2 "$2"
             fi ;;
       esac`,
    );
  });

  it("makes a key, proves it, and only then tells its public key", () => {
    const { status, stdout } = newKey();
    expect(status).toBe(0);
    const files = readdirSync(folder());
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^backup-key-\d{4}-\d\d-\d\d-\d{6}\.age$/);
    expect(stdout).toContain(join(folder(), files[0] ?? ""));
    expect(stdout).toContain(
      `gh variable set AGE_RECIPIENT -R Goncar29/sportime-backups --body "${PUBLIC}"`,
    );
    expect(statSync(folder()).mode & 0o777).toBe(0o700);
    expect(statSync(join(folder(), files[0] ?? "")).mode & 0o777).toBe(0o600);
  });

  it("never touches the key there was, not even in the same second", () => {
    standIn("date", "echo 2026-12-29-101112");
    newKey();
    const file = join(folder(), "backup-key-2026-12-29-101112.age");
    writeFileSync(file, "the old key");
    const { status, stdout } = newKey();
    expect(status).toBe(1);
    expect(stdout).not.toContain("age1");
    expect(readFileSync(file, "utf8")).toBe("the old key");
  });

  it.each(["keygen", "passphrase", "open", "wrong-public", "wrong-word"])(
    "leaves no file and tells no public key when it fails (%s)",
    (broken) => {
      const { status, stdout, stderr } = newKey(broken);
      expect(status).not.toBe(0);
      expect(stdout + stderr).not.toContain("age1");
      expect(stderr).toContain("No key was made");
      expect(readdirSync(folder())).toEqual([]);
    },
  );

  it("asks for nothing more when the two passphrases do not match", () => {
    expect(newKey("passphrase").stdout).not.toContain("2 of 3");
  });

  it("refuses a folder inside a repository", () => {
    spawnSync("git", ["init", "-q", scratch]);
    const { status, stderr } = newKey();
    expect(status).toBe(1);
    expect(stderr).toContain("repository");
    expect(existsSync(folder()) ? readdirSync(folder()) : []).toEqual([]);
  });
});

describe("the workflow", () => {
  const workflow = read("backup.workflow.yml");
  /** Without the comments, which may name anything. */
  const code = workflow.replace(/^\s*#.*$/gm, "");
  const steps = code.split(/^ {6}- /m).slice(1);
  const stepWith = (text: string) => {
    const found = steps.filter((step) => step.includes(text));
    expect(found).toHaveLength(1);
    return found[0] ?? "";
  };
  /** The commands of a step, run as GitHub does. */
  const runStep = (text: string, env: Record<string, string>) => {
    const script =
      stepWith(text)
        .split("run: |\n")[1]
        ?.replace(/^ {10}/gm, "") ?? "";
    expect(script).not.toBe("");
    // GitHub would write these into the script, where a value could become an order.
    expect(script).not.toContain("${{");
    const file = join(scratch, "step.sh");
    writeFileSync(file, script);
    return bash(["--noprofile", "--norc", "-eo", "pipefail", file], {
      RUNNER_TEMP: scratch,
      ...env,
    });
  };

  it("keeps each copy for the 28 days the privacy text tells, and only if there is one", () => {
    const upload = stepWith("actions/upload-artifact@");
    expect(upload).toMatch(/^ {10}retention-days: 28$/m);
    expect(upload).toMatch(/^ {10}if-no-files-found: error$/m);
    expect(code.match(/upload-artifact/g)).toHaveLength(1);
    expect(code).not.toMatch(/if: .*(always|failure)\(\)|continue-on-error/);
  });

  it("runs only on main, with these permissions and no others", () => {
    expect(code).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
    expect(
      code
        .match(/^permissions:\n(?:(?: .*)?\n)+/m)?.[0]
        .trim()
        .split(/\s*\n\s*/),
    ).toEqual(["permissions:", "contents: read", "id-token: write", "actions: read"]);
    expect(code.match(/permissions:/g)).toHaveLength(1);
  });

  it("names every action by its full commit id, and this repository's code too", () => {
    const uses = [...workflow.matchAll(/uses: (.*)$/gm)].map(([, action]) => action);
    expect(uses).toHaveLength(4);
    for (const action of uses)
      expect(action).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    expect(stepWith("actions/checkout@")).toMatch(
      /^ {10}ref: (REPLACE_WITH_A_FULL_COMMIT_ID|[0-9a-f]{40})$/m,
    );
  });

  it("gives Google's access only to the step that copies, by the environment", () => {
    expect(code.match(/access_token \}\}/g)).toHaveLength(1);
    expect(stepWith("runCopy.ts")).toContain(
      "BACKUP_ACCESS_TOKEN: ${{ steps.google.outputs.access_token }}",
    );
    expect(code).not.toContain("secrets.");
  });

  it("runs once a day, never two at once, with a short access (S5, D7)", () => {
    expect(code.match(/cron: .*/g)).toEqual(['cron: "23 8 * * *"']);
    expect(code).toMatch(/^concurrency:\n {2}group: backup\n {2}cancel-in-progress: false$/m);
    expect(code).toMatch(/^ {10}access_token_lifetime: 600s$/m);
    expect(code).toMatch(/^ {10}persist-credentials: false$/m);
  });

  describe("the guard of the runs by hand", () => {
    const NAME = "Do not read too much in one day";
    const at = (id: number, status: string, conclusion: string | null) => ({
      id,
      status,
      conclusion,
    });
    const THIS = at(1, "in_progress", null);
    const guard = (runs: object[], anyway = "false", attempt = "1") => {
      writeFileSync(join(scratch, "runs.json"), JSON.stringify({ workflow_runs: runs }));
      // As gh does: the answer, through the filter that follows --jq.
      standIn(
        "gh",
        `printf '%s\\n' "$@" > "$HOME/asked"
         while [[ "$1" != "--jq" ]]; do shift; done
         jq -r "$2" "$HOME/runs.json"`,
      );
      return runStep(NAME, {
        GITHUB_REPOSITORY: "Goncar29/sportime-backups",
        GITHUB_RUN_ID: "1",
        RUN_ANYWAY: anyway,
        RUN_ATTEMPT: attempt,
      });
    };

    it("is only for them, and for one that is run again: the daily run is never refused", () => {
      expect(stepWith(NAME)).toMatch(
        /^ {8}if: github\.event_name == 'workflow_dispatch' \|\| github\.run_attempt > 1$/m,
      );
      expect(steps[0]).toContain(NAME);
    });

    it("lets one pass after another run, whatever failed", () => {
      const failed = [at(2, "completed", "failure"), at(3, "completed", "cancelled")];
      expect(guard([THIS]).status).toBe(0);
      expect(guard([THIS, ...failed, at(4, "completed", "success")]).status).toBe(0);
      const asked = readFileSync(join(scratch, "asked"), "utf8");
      expect(asked).toContain("repos/Goncar29/sportime-backups/actions/workflows/backup.yml/runs");
      const since = /created=>=(\S+)/.exec(asked)?.[1] ?? "";
      expect(Math.abs(Date.now() - 20 * 3_600_000 - Date.parse(since))).toBeLessThan(60_000);
    });

    it("refuses the third of a day, telling how to run it anyway", () => {
      for (const other of [at(3, "completed", "success"), at(3, "in_progress", null)]) {
        const ended = guard([THIS, at(2, "completed", "success"), other]);
        expect(ended.status).toBe(1);
        expect(ended.stdout).toContain("run_anyway");
        expect(guard([THIS, at(2, "completed", "success"), other], "true").status).toBe(0);
      }
    });

    it("refuses to run one again, which GitHub does not count, unless asked to run anyway", () => {
      const again = guard([THIS], "false", "2");
      expect(again.status).toBe(1);
      expect(again.stdout).toContain("Start a new one by hand");
      // The daily one has no inputs.
      expect(guard([THIS], "", "2").status).toBe(1);
      expect(guard([THIS], "true", "2").status).toBe(0);
    });

    it("refuses when it cannot know", () => {
      guard([]);
      standIn("gh", "exit 1");
      const env = { GITHUB_REPOSITORY: "a/b", GITHUB_RUN_ID: "1", RUN_ANYWAY: "false" };
      expect(runStep(NAME, env).status).not.toBe(0);
      standIn("gh", "echo");
      expect(runStep(NAME, env).status).not.toBe(0);
    });
  });

  it("refuses a public key that is not one", () => {
    const check = (key: string) => runStep("Check the public key", { AGE_RECIPIENT: key }).status;
    expect(["age1abc", "", "ssh-rsa", "age1$(id)", "AGE-SECRET-KEY-1"].map(check)).toEqual([
      0, 1, 1, 1, 1,
    ]);
  });

  it("fails when the copy fails, though what encrypts it ends well", () => {
    standIn("node", "echo part; exit 1");
    standIn("age", 'cat > "$4"');
    const env = { AGE_RECIPIENT: "age1abc" };
    expect(runStep("runCopy.ts", env).status).not.toBe(0);
    rmSync(join(scratch, "backup"), { recursive: true });
    standIn("node", "echo all");
    expect(runStep("runCopy.ts", env).status).toBe(0);
  });

  it("refuses a file that is not age's, or too small", () => {
    mkdirSync(join(scratch, "backup"));
    const check = (content: string) => {
      writeFileSync(join(scratch, "backup", "a.age"), content);
      return runStep("Check that it is encrypted", {}).status;
    };
    expect(check(`age-encryption.org/v1\n${"x".repeat(5000)}`)).toBe(0);
    expect(check("x".repeat(5000))).toBe(1);
    // What age 1.4 makes of nothing, with the kind of key it makes by default.
    expect(check(`age-encryption.org/v1\n${"x".repeat(1637)}`)).toBe(1);
  });

  it("only installs the age whose sum it knows", () => {
    // A good package, but another one: only its sum tells.
    standIn(
      "curl",
      'while [ "$1" != "-o" ]; do shift; done; mkdir -p age; echo other > age/age; tar -czf "$2" age',
    );
    const path = join(scratch, "github-path");
    const env = { AGE_VERSION: "v1.4.0", AGE_SHA256: "0".repeat(64), GITHUB_PATH: path };
    expect(runStep("Install age", env).status).not.toBe(0);
    expect(existsSync(path)).toBe(false);
  });
});

describe("check.sh", () => {
  const HOUR = 3_600_000;
  const NOW = Date.UTC(2027, 0, 20, 15);
  const dailyRun = (daysAgo: number, count = 42) => ({
    databaseId: 1000 - daysAgo,
    // The schedule's hour.
    createdAt: new Date(Date.UTC(2027, 0, 20 - daysAgo, 8, 23)).toISOString().replace(".000", ""),
    count,
  });
  const WEEK = Array.from({ length: 9 }, (_, daysAgo) => dailyRun(daysAgo));

  /** A copy as runCopy.ts writes it, with someone's data in it. */
  const copyOf = (count: number) =>
    [
      {
        format: "sportime-backup",
        version: 1,
        project: "p",
        readTime: "2027-01-20T08:24:00Z",
        count,
      },
      ...Array.from({ length: count }, (_, id) => ({
        path: `users/uid-of-ana/history/${id}`,
        fields: { name: { stringValue: "Ana Secreta" } },
        createTime: "t",
        updateTime: "t",
      })),
      { end: true, count },
    ]
      .map((line) => `${JSON.stringify(line)}\n`)
      .join("");

  interface World {
    runs?: ReturnType<typeof dailyRun>[];
    isPrivate?: boolean;
    state?: string;
    copy?: string;
    opens?: boolean;
    now?: number;
  }
  const check = (
    {
      runs = WEEK,
      isPrivate = true,
      state = "active",
      copy = copyOf(42),
      opens = true,
      now = NOW,
    }: World,
    ...args: string[]
  ) => {
    writeFileSync(join(scratch, "runs.json"), JSON.stringify(runs));
    writeFileSync(join(scratch, "copy"), copy);
    mkdirSync(join(scratch, "sportime-keys"), { recursive: true });
    for (const day of ["2026-01-01", "2026-12-29"]) {
      writeFileSync(join(scratch, "sportime-keys", `backup-key-${day}-101112.age`), day);
    }
    standIn("date", `exec /usr/bin/env -i /bin/date "$@"`);
    standIn(
      "gh",
      `case "$1 $2" in
         "api repos/Goncar29/sportime-backups") echo ${isPrivate} ;;
         "api repos/Goncar29/sportime-backups/actions/workflows/backup.yml") echo ${state} ;;
         "run list") while [[ "$1" != "--jq" ]]; do shift; done; jq -r "$2" "$HOME/runs.json" ;;
         "run view") echo "x	y	Copied $(jq -r ".[] | select(.databaseId == $3) | .count" "$HOME/runs.json") documents, as of" ;;
         "run download") echo "$3" > "$HOME/downloaded"; while [[ "$1" != "-D" ]]; do shift; done; echo closed > "$2/sportime.age"; echo "$2" > "$HOME/folder" ;;
         *) exit 1 ;;
       esac`,
    );
    standIn("age", `echo "$@" > "$HOME/age-asked"; ${opens ? 'cat "$HOME/copy"' : "exit 1"}`);
    return bash([fileHere("check.sh"), ...args], { CHECK_NOW: String(now / 1000) });
  };
  const folderLeft = () => existsSync(readFileSync(join(scratch, "folder"), "utf8").trim());

  it("says all is well, opening the last copy with the newest key, and leaves nothing", () => {
    const { status, stdout, stderr } = check({});
    expect(stderr).toBe("");
    expect(stdout).not.toContain("PROBLEM");
    expect(stdout).toContain("All is well");
    expect(stdout).toContain("42 documents");
    expect(status).toBe(0);
    expect(readFileSync(join(scratch, "downloaded"), "utf8").trim()).toBe("1000");
    expect(readFileSync(join(scratch, "age-asked"), "utf8")).toContain("backup-key-2026-12-29");
    expect(folderLeft()).toBe(false);
    for (const personal of ["uid-of-ana", "Ana Secreta"]) expect(stdout).not.toContain(personal);
  });

  it.each<[string, World, string]>([
    ["the last copy is old", { runs: WEEK.slice(2) }, "last copy"],
    ["there is none", { runs: [] }, "no copy"],
    ["a day has none", { runs: WEEK.filter((_, daysAgo) => daysAgo !== 3) }, "2027-01-17"],
    ["the repository is public", { isPrivate: false }, "public"],
    ["the schedule is off", { state: "disabled_inactivity" }, "disabled_inactivity"],
    ["the documents drop", { runs: [dailyRun(0, 33), ...WEEK.slice(1)], copy: copyOf(33) }, "33"],
    ["they get near the limit", { runs: WEEK.map((run) => ({ ...run, count: 12_001 })) }, "15,000"],
    ["the key does not open it", { opens: false }, "did not open"],
    ["the copy is cut", { copy: copyOf(42).slice(0, -30) }, "did not open"],
    ["it has other documents than its run said", { copy: copyOf(41) }, "41"],
  ])("tells it, and fails, when %s", (_, world, told) => {
    const { status, stdout } = check(world);
    expect(stdout).toMatch(/PROBLEM/);
    expect(stdout).toContain(told);
    expect(stdout).not.toContain("All is well");
    expect(status).toBe(1);
    if (existsSync(join(scratch, "folder"))) expect(folderLeft()).toBe(false);
  });

  it("does not take for missing the days before the first copy, nor today", () => {
    const beforeTodays = Date.UTC(2027, 0, 20, 7);
    expect(check({ runs: WEEK.slice(1, 3), now: beforeTodays }).status).toBe(0);
  });

  it("takes a last copy of up to 36 hours", () => {
    const last = Date.parse(WEEK[1]!.createdAt);
    expect(check({ runs: WEEK.slice(1), now: last + 35.9 * HOUR }).status).toBe(0);
    expect(check({ runs: WEEK.slice(1), now: last + 36.1 * HOUR }).status).toBe(1);
  });

  it("can do without the key, saying that it did not open any", () => {
    const { status, stdout } = check({ opens: false }, "--quick");
    expect(status).toBe(0);
    expect(stdout).toContain("not opened");
    expect(existsSync(join(scratch, "downloaded"))).toBe(false);
  });

  it.each([
    "api repos/Goncar29/sportime-backups",
    "api repos/Goncar29/sportime-backups/actions",
    "run list",
    "run view",
    "run download",
  ])("stops when GitHub does not answer to %s, never saying that all is well", (asked) => {
    check({});
    const script = readFileSync(join(bin, "gh"), "utf8").replace("#!/usr/bin/env bash", "");
    const exact = asked.endsWith("backups") ? "" : "*";
    standIn("gh", `case "$1 $2" in "${asked}"${exact}) exit 1 ;; esac\n${script}`);
    const { status, stdout, stderr } = bash([fileHere("check.sh")], {
      CHECK_NOW: String(NOW / 1000),
    });
    expect(status).toBe(1);
    expect(stderr).toContain("GitHub did not answer");
    expect(stdout).not.toContain("PROBLEM");
    expect(stdout).not.toContain("All is well");
  });

  it("does not trust a copy that age gave whole and then refused", () => {
    check({});
    standIn("age", 'cat "$HOME/copy"; exit 1');
    const { status, stdout } = bash([fileHere("check.sh")], { CHECK_NOW: String(NOW / 1000) });
    expect(status).toBe(1);
    expect(stdout).toContain("did not open");
  });
});
