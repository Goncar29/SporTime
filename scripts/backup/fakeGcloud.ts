/**
 * Stands in for gcloud in shell.test.ts: it knows the few commands of setup.sh and keeps what they
 * make in the file STATE. It proves the script's order and decisions, not what Google answers.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

interface Binding {
  role: string;
  member: string;
}
interface State {
  pool?: string;
  provider?: string;
  condition?: string;
  account?: boolean;
  /** Who may do what in the project, and who may act as the account. */
  project: Binding[];
  actAs: Binding[];
  /** The start of a command that fails, as when there is no permission. */
  broken?: string;
  /** Deletions that answer well and do nothing. */
  stuck?: boolean;
}

const { STATE = "", LOG = "" } = process.env;
const state: State = existsSync(STATE)
  ? (JSON.parse(readFileSync(STATE, "utf8")) as State)
  : { project: [], actAs: [] };

const all = process.argv.slice(2);
const words = all.filter((word) => !word.startsWith("--"));
const flag = (name: string) =>
  all.find((word) => word.startsWith(`--${name}=`))?.slice(name.length + 3) ?? "";
const command = words.join(" ");
appendFileSync(LOG, `${all.join(" ")}\n`);

function fail(message: string): never {
  process.stderr.write(`ERROR: (gcloud) ${message}\n`);
  process.exit(1);
}
if (state.broken !== undefined && command.startsWith(state.broken)) {
  fail("PERMISSION_DENIED: The caller does not have permission");
}

const say = (lines: string[]) => process.stdout.write(lines.map((line) => `${line}\n`).join(""));
const binding = () => ({ role: flag("role"), member: flag("member") });
/** As Google does: giving what is already given changes nothing. */
const added = (list: Binding[]) => {
  const given = binding();
  const there = list.some(({ role, member }) => role === given.role && member === given.member);
  return there ? list : [...list, given];
};
const without = (list: Binding[], { role, member }: Binding) => {
  const left = list.filter((one) => one.role !== role || one.member !== member);
  if (left.length === list.length) fail("Policy binding with the specified member not found");
  return left;
};
const POOL = "projects/123/locations/global/workloadIdentityPools/github-backups";

const commands: [string, () => void][] = [
  ["services enable", () => {}],
  ["projects describe", () => say(["123"])],
  [
    "projects get-iam-policy",
    () => say(state.project.map(({ role, member }) => `${role}\t${member}`)),
  ],
  [
    "projects add-iam-policy-binding",
    () => {
      if (!state.account) fail("Service account does not exist");
      state.project = added(state.project);
    },
  ],
  [
    "projects remove-iam-policy-binding",
    () => {
      const left = without(state.project, binding());
      if (!state.stuck) state.project = left;
    },
  ],
  [
    "iam service-accounts list",
    () => say(["other@example.com", ...(state.account ? [accountName] : [])]),
  ],
  [
    "iam service-accounts create",
    () => {
      if (state.account) fail("ALREADY_EXISTS");
      state.account = true;
    },
  ],
  [
    "iam service-accounts delete",
    () => {
      if (!state.account) fail("NOT_FOUND");
      state.account = false;
      state.actAs = [];
    },
  ],
  [
    "iam service-accounts get-iam-policy",
    () => say(state.actAs.map(({ role, member }) => `${role}\t${member}`)),
  ],
  ["iam service-accounts add-iam-policy-binding", () => void (state.actAs = added(state.actAs))],
  [
    "iam service-accounts remove-iam-policy-binding",
    () => void (state.actAs = without(state.actAs, binding())),
  ],
  [
    "iam workload-identity-pools providers list",
    () => {
      if (state.pool !== "ACTIVE") fail("NOT_FOUND: Requested entity was not found.");
      if (state.provider) say([`${POOL}/providers/github\t${state.provider}`]);
    },
  ],
  [
    "iam workload-identity-pools providers create-oidc",
    () => {
      if (state.provider) fail("ALREADY_EXISTS");
      state.provider = "ACTIVE";
      state.condition = flag("attribute-condition");
    },
  ],
  [
    "iam workload-identity-pools providers update-oidc",
    () => {
      if (state.provider !== "ACTIVE") fail("NOT_FOUND");
      state.condition = flag("attribute-condition");
    },
  ],
  ["iam workload-identity-pools providers undelete", () => void (state.provider = "ACTIVE")],
  ["iam workload-identity-pools providers delete", () => void (state.provider = "DELETED")],
  [
    "iam workload-identity-pools list",
    () => {
      if (!all.includes("--show-deleted")) fail("The test expects --show-deleted");
      say([`${POOL}-other\tACTIVE`, ...(state.pool ? [`${POOL}\t${state.pool}`] : [])]);
    },
  ],
  [
    "iam workload-identity-pools create",
    () => {
      if (state.pool) fail("ALREADY_EXISTS");
      state.pool = "ACTIVE";
    },
  ],
  ["iam workload-identity-pools undelete", () => void (state.pool = "ACTIVE")],
  ["iam workload-identity-pools delete", () => void (state.pool = "DELETED")],
];
const accountName = "backup-reader@sportime-4dc6e.iam.gserviceaccount.com";

const known = commands.find(([start]) => command.startsWith(start));
if (known === undefined) fail(`The test does not know this command: ${command}`);
known[1]();
writeFileSync(STATE, JSON.stringify(state));
