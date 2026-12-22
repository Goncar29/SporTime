import { expect, test as base, type Page } from "@playwright/test";
import {
  type Account,
  addContact,
  clearEmulatorData,
  contactOf,
  eventually,
  idTokenFor,
  listMe,
  newAccount,
  openContacts,
  openedPage,
  openTab,
  requestAs,
  stored,
  storedContacts,
  uniqueName,
} from "./helpers";

/** Two people on two browsers: Ana on the test's page, Beto on a page of his own browser. */
const test = base.extend<{ betoPage: Page }>({
  betoPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    await use(await context.newPage());
    await context.close();
  },
});

test.beforeEach(clearEmulatorData);
// Two signed-in browsers and several trips to the server each: generous for a slow machine.
test.describe.configure({ timeout: 300_000 });

// ---------------------------------------------------------------------------------------------
// What the server holds

interface StoredRoutine {
  id: string | undefined;
  name: string | undefined;
  /** Every field the document holds, so an unexpected or missing key shows. */
  keys: string[];
  createdAt: string | undefined;
  exercises: (string | undefined)[];
  groups: string | undefined;
}

/** Each routine as the server holds it, oldest first. */
const storedRoutines = async (uid: string): Promise<StoredRoutine[]> =>
  (await stored(uid, "routines"))
    .map(({ name, fields }) => ({
      id: name.split("/").pop(),
      name: fields.name?.stringValue,
      keys: Object.keys(fields).sort(),
      createdAt: fields.createdAt?.integerValue,
      exercises: (fields.stages?.arrayValue?.values ?? []).map(
        (stage) => stage.mapValue?.fields?.exercises?.stringValue,
      ),
      groups: fields.groups?.stringValue,
    }))
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));

const routineNames = async (uid: string) => (await storedRoutines(uid)).map(({ name }) => name);

// ---------------------------------------------------------------------------------------------
// Hand-crafted writes, through the security rules

/** Firestore's REST encoding, with lists, for hand-crafted routines. */
type Value =
  | { stringValue: string }
  | { integerValue: string }
  | { booleanValue: boolean }
  | { arrayValue: { values: Value[] } }
  | { mapValue: { fields: Record<string, Value> } };

type Plain = string | number | boolean | readonly Plain[] | { readonly [key: string]: Plain };

const encode = (value: Plain): Value =>
  typeof value === "string"
    ? { stringValue: value }
    : typeof value === "number"
      ? { integerValue: String(value) }
      : typeof value === "boolean"
        ? { booleanValue: value }
        : Array.isArray(value)
          ? { arrayValue: { values: value.map(encode) } }
          : { mapValue: { fields: encodeAll(value as { [key: string]: Plain }) } };
const encodeAll = (fields: { readonly [key: string]: Plain }) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)]));

const DATABASE = "projects/demo-sportime/databases/(default)/documents";

/**
 * Replaces a whole document as a signed-in user would, through the security rules; `serverTime`
 * names a field set to the server's time (an inbox copy's sentAt). Answers the HTTP status.
 */
async function replaceAs(
  idToken: string,
  path: string,
  fields: { readonly [key: string]: Plain },
  serverTime?: string,
) {
  const response = await fetch(`http://127.0.0.1:8080/v1/${DATABASE}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `${DATABASE}/${path}`, fields: encodeAll(fields) },
          ...(serverTime
            ? { updateTransforms: [{ fieldPath: serverTime, setToServerValue: "REQUEST_TIME" }] }
            : {}),
        },
      ],
    }),
  });
  return response.status;
}

/**
 * Groups the rules must refuse in any routine or copy (routine-groups D1, D2, D6): each breaks one
 * limit of `stage:first-last:rounds:rest` joined by ';', or is not text at all.
 */
const MALFORMED_GROUPS: [string, Plain][] = [
  ["no rounds", "0:0-1:0:60"],
  ["21 rounds", "0:0-1:21:60"],
  ["a rest over an hour", "0:0-1:3:3601"],
  ["a negative rest", "0:0-1:3:-1"],
  ["exercise 15", "0:0-15:3:60"],
  ["stage 10", "10:0-1:3:60"],
  ["a leading zero", "0:00-1:3:60"],
  ["a trailing separator", "0:0-1:3:60;"],
  ["a missing field", "0:0-1:3"],
  ["an empty text", ""],
  ["something else around it", "0:0-1:3:60\n<script>"],
  ["71 groups", Array.from({ length: 71 }, () => "0:0-1:3:60").join(";")],
  ["a number", 3],
  ["a list", ["0:0-1:3:60"]],
];

// ---------------------------------------------------------------------------------------------
// Screens

/** Text the app isolates in accessible names and messages (U+2068/U+2069). */
const iso = (text: string) => `\u2068${text}\u2069`;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const routineList = (page: Page) => page.getByRole("list", { name: "Routines" });
const listedRoutine = (page: Page, name: string) =>
  routineList(page).getByRole("button", {
    name: new RegExp(`^(?:New )?${escaped(iso(name))} `, "i"),
  });

async function openRoutines(page: Page) {
  await openTab(page, "Profile");
  await page.getByRole("button", { name: /^Routines/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
}

async function openRoutine(page: Page, name: string) {
  await listedRoutine(page, name).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}

interface ExerciseInput {
  name: string;
  reps: string;
  rest?: string;
}

/**
 * Creates a one-stage routine from the Routines screen; with `group`, its first two exercises
 * become a superset of those rounds and rest (S1-S4).
 */
async function createRoutine(
  page: Page,
  name: string,
  exercises: ExerciseInput[],
  group?: { rounds: string; rest: string },
) {
  await page.getByRole("button", { name: "New routine" }).click();
  await page.getByRole("textbox", { name: "Routine name" }).fill(name);
  await page.getByRole("button", { name: "Add stage" }).click();
  for (const [index, exercise] of exercises.entries()) {
    if (index > 0) await page.getByRole("button", { name: "Add exercise" }).click();
    const row = page.getByRole("group", {
      name: new RegExp(`^Exercise ${index + 1}(?: · [A-Z]\\d+)?$`),
    });
    await row.getByLabel("Exercise name", { exact: true }).fill(exercise.name);
    await row.getByRole("textbox", { name: "Reps", exact: true }).fill(exercise.reps);
    if (exercise.rest) {
      await row.getByRole("textbox", { name: "Rest", exact: true }).fill(exercise.rest);
    }
  }
  if (group) {
    await page
      .getByRole("button", { name: `Group with next (${iso(exercises[0]!.name)})`, exact: true })
      .click();
    const superset = page.getByRole("group", { name: "Superset A", exact: true });
    await superset.getByRole("textbox", { name: "Rounds", exact: true }).fill(group.rounds);
    await superset
      .getByRole("textbox", { name: "Rest after each round", exact: true })
      .fill(group.rest);
  }
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
}

/** A routine's view, one entry per row: the group header, or the exercise and its cells. */
const viewRows = (page: Page) =>
  page
    .getByRole("table")
    .first()
    .evaluate((table) =>
      Array.from(table.querySelectorAll("tbody tr"), (row) =>
        Array.from(row.querySelectorAll("th, td"), (cell) =>
          (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
        ),
      ),
    );

/** From a routine's view: Share, pick the recipient, Continue, and confirm with Send. */
async function shareTo(page: Page, routineName: string, recipient: Account) {
  await page.getByRole("button", { name: `Share ${iso(routineName)}`, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Share routine" })).toBeVisible();
  await page.getByRole("checkbox", { name: iso(recipient.name), exact: true }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Result" }).getByRole("listitem").filter({
      hasText: recipient.name,
    }),
  ).toContainText("Sent.", { timeout: 60_000 });
}

/**
 * Beto lets people find him by email and stays signed in on his page; Ana signs in on hers and
 * adds him as a contact.
 */
async function anaAndBeto(page: Page, betoPage: Page) {
  const beto = await newAccount(await openedPage(betoPage), "beto");
  await listMe(betoPage, beto);
  const ana = await newAccount(await openedPage(page), "ana");
  await openContacts(page);
  await addContact(page, beto.email);
  await eventually(() => storedContacts(ana.uid)).toEqual([contactOf(beto)]);
  return { ana, beto };
}

const SUPERSET = [
  { name: "Press banca", reps: "8", rest: "120" },
  { name: "Remo", reps: "10", rest: "120" },
  { name: "Curl", reps: "12", rest: "45" },
];
/** The superset of the first two exercises, 4 rounds resting 60 s, as stored (D1). */
const STORED_SUPERSET = "0:0-1:4:60";
const SUPERSET_LINES = "Press banca\t8\t120\t\t\t\nRemo\t10\t120\t\t\t\nCurl\t12\t45\t\t\t";
const SUPERSET_VIEW = [
  ["Superset A: 4 rounds, 60'' rest after each round"],
  ["A1 Press banca", "8", "—"],
  ["A2 Remo", "10", "—"],
  ["Curl", "12", "45''"],
];

// ---------------------------------------------------------------------------------------------

test("a grouped routine persists across reload, and the rules refuse malformed groups, extra keys and other users (S2-S4, S6, S9, D6)", async ({
  page,
  browser,
}) => {
  const me = await newAccount(await openedPage(page), "groups");
  await openRoutines(page);
  await createRoutine(page, "Torso", SUPERSET, { rounds: "4", rest: "60" });

  // Stored with the groups key next to the unchanged exercise lines (D1).
  await eventually(() => storedRoutines(me.uid)).toEqual([
    {
      id: expect.any(String),
      name: "Torso",
      keys: ["createdAt", "groups", "name", "stages"],
      createdAt: expect.any(String),
      exercises: [SUPERSET_LINES],
      groups: STORED_SUPERSET,
    },
  ]);
  const [saved] = await storedRoutines(me.uid);
  const path = `users/${me.uid}/routines/${saved!.id}`;

  // After a reload it is read back from the server with its group.
  await page.reload();
  await openRoutines(page);
  await openRoutine(page, "Torso");
  expect(await viewRows(page)).toEqual(SUPERSET_VIEW);

  // My own token, through the rules: the same routine with malformed groups or an extra key, as
  // an edit and as a new routine, is refused, and what is stored stays as it was.
  const owner = await idTokenFor(me.name);
  expect(owner.uid).toBe(me.uid);
  const valid = {
    name: "Torso",
    createdAt: Number(saved!.createdAt),
    stages: [{ exercises: SUPERSET_LINES }],
    groups: STORED_SUPERSET,
  };
  const refused: [string, { [key: string]: Plain }][] = [
    ...MALFORMED_GROUPS.map(([what, groups]): [string, { [key: string]: Plain }] => [
      `groups with ${what}`,
      { ...valid, groups },
    ]),
    ["an extra key", { ...valid, supersets: STORED_SUPERSET }],
    ["groups per stage", { ...valid, stages: [{ exercises: SUPERSET_LINES, groups: "0-1" }] }],
  ];
  for (const [index, [what, fields]] of refused.entries()) {
    expect(await replaceAs(owner.idToken, path, fields), `edit: ${what}`).toBe(403);
    expect(
      await replaceAs(owner.idToken, `users/${me.uid}/routines/new-${index}`, fields),
      `create: ${what}`,
    ).toBe(403);
  }
  expect(await storedRoutines(me.uid)).toEqual([saved]);

  // Another signed-in user can neither read, list, overwrite, plant nor delete it.
  const stranger = await idTokenFor(uniqueName("stranger"));
  expect(stranger.uid).not.toBe(me.uid);
  expect(await requestAs(stranger.idToken, "GET", path)).toBe(403);
  expect(await requestAs(stranger.idToken, "GET", `users/${me.uid}/routines`)).toBe(403);
  expect(await replaceAs(stranger.idToken, path, { ...valid, groups: "0:0-2:2:30" })).toBe(403);
  expect(await replaceAs(stranger.idToken, `users/${me.uid}/routines/planted`, valid)).toBe(403);
  expect(await requestAs(stranger.idToken, "DELETE", path)).toBe(403);
  expect(await storedRoutines(me.uid)).toEqual([saved]);
  // The stranger's token works for their own routines: the refusals were the path's doing.
  expect(await replaceAs(stranger.idToken, `users/${stranger.uid}/routines/own`, valid)).toBe(200);

  // Nor through the app: signed in on another browser, their Routines has none of mine.
  const strangerContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "en-US",
  });
  try {
    const strangerPage = await strangerContext.newPage();
    await newAccount(await openedPage(strangerPage), "stranger-app");
    await openRoutines(strangerPage);
    await expect(strangerPage.getByText(/No routines yet/)).toBeVisible({ timeout: 30_000 });
  } finally {
    await strangerContext.close();
  }

  // The same edit with valid groups is accepted, and the open page follows it: the refusals
  // above were the groups' and the key's doing.
  expect(await replaceAs(owner.idToken, path, { ...valid, groups: "0:0-2:2:30" })).toBe(200);
  await expect(
    page.getByText("Circuit A: 2 rounds, 30'' rest after each round", { exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  expect((await storedRoutines(me.uid))[0]?.groups).toBe("0:0-2:2:30");
});

test("sharing a grouped routine delivers its groups, the receiver keeps them on save, and a copy with malformed groups is refused (S6, S9, D6)", async ({
  page,
  betoPage,
}) => {
  const { ana, beto } = await anaAndBeto(page, betoPage);
  await openRoutines(page);
  await createRoutine(page, "Torso", SUPERSET, { rounds: "4", rest: "60" });
  await eventually(async () => (await storedRoutines(ana.uid))[0]?.groups).toBe(STORED_SUPERSET);
  await openRoutine(page, "Torso");
  await shareTo(page, "Torso", beto);

  // Received by itself with the same groups, out of the inbox, and shown as A1/A2.
  await eventually(() => routineNames(beto.uid)).toEqual(["Torso"]);
  await eventually(() => stored(beto.uid, "inbox")).toEqual([]);
  const [received] = await storedRoutines(beto.uid);
  expect(received).toMatchObject({
    keys: ["createdAt", "groups", "name", "receivedFrom", "stages"],
    exercises: [SUPERSET_LINES],
    groups: STORED_SUPERSET,
  });
  await openRoutines(betoPage);
  await openRoutine(betoPage, "Torso");
  expect(await viewRows(betoPage)).toEqual(SUPERSET_VIEW);

  // Beto edits his copy: the groups stay, with his new rounds.
  await betoPage.getByRole("button", { name: `Edit ${iso("Torso")}`, exact: true }).click();
  await expect(betoPage.getByRole("heading", { level: 1, name: "Edit routine" })).toBeVisible();
  await betoPage.getByRole("textbox", { name: "Routine name" }).fill("Torso de Beto");
  await betoPage
    .getByRole("group", { name: "Superset A", exact: true })
    .getByRole("textbox", { name: "Rounds", exact: true })
    .fill("5");
  await betoPage.getByRole("button", { name: "Save changes" }).click();
  await expect(betoPage.getByRole("heading", { level: 1 })).toHaveText("Torso de Beto");
  await eventually(() => storedRoutines(beto.uid)).toEqual([
    { ...received, name: "Torso de Beto", groups: "0:0-1:5:60" },
  ]);
  // Ana's own routine is untouched.
  expect((await storedRoutines(ana.uid))[0]?.groups).toBe(STORED_SUPERSET);

  // Ana's own token, by hand: a copy with malformed groups or an extra key is refused, and
  // nothing reaches Beto.
  const sender = await idTokenFor(ana.name);
  expect(sender.uid).toBe(ana.uid);
  const copy = {
    fromUid: ana.uid,
    fromEmail: ana.email,
    fromName: ana.name,
    name: "A mano",
    stages: [{ exercises: SUPERSET_LINES }],
    groups: STORED_SUPERSET,
  };
  const refused: [string, { [key: string]: Plain }][] = [
    ...MALFORMED_GROUPS.map(([what, groups]): [string, { [key: string]: Plain }] => [
      `groups with ${what}`,
      { ...copy, groups },
    ]),
    ["an extra key", { ...copy, supersets: STORED_SUPERSET }],
  ];
  for (const [index, [what, fields]] of refused.entries()) {
    expect(
      await replaceAs(sender.idToken, `users/${beto.uid}/inbox/bad-${index}`, fields, "sentAt"),
      what,
    ).toBe(403);
  }
  expect(await stored(beto.uid, "inbox")).toEqual([]);
  expect(await routineNames(beto.uid)).toEqual(["Torso de Beto"]);

  // The same copy with valid groups is accepted and received with them: the refusals were the
  // groups' doing.
  expect(await replaceAs(sender.idToken, `users/${beto.uid}/inbox/good`, copy, "sentAt")).toBe(200);
  await eventually(() => routineNames(beto.uid)).toEqual(["Torso de Beto", "A mano"]);
  await eventually(() => stored(beto.uid, "inbox")).toEqual([]);
  expect((await storedRoutines(beto.uid))[1]?.groups).toBe(STORED_SUPERSET);
});

test("a routine without groups still saves and shares as before, with no groups key (S6, D1)", async ({
  page,
  betoPage,
}) => {
  const { ana, beto } = await anaAndBeto(page, betoPage);
  await openRoutines(page);
  await createRoutine(page, "Simple", SUPERSET);
  await eventually(() => storedRoutines(ana.uid)).toEqual([
    {
      id: expect.any(String),
      name: "Simple",
      keys: ["createdAt", "name", "stages"],
      createdAt: expect.any(String),
      exercises: [SUPERSET_LINES],
      groups: undefined,
    },
  ]);
  await openRoutine(page, "Simple");
  expect(await viewRows(page)).toEqual([
    ["Press banca", "8", "120''"],
    ["Remo", "10", "120''"],
    ["Curl", "12", "45''"],
  ]);
  await shareTo(page, "Simple", beto);
  await eventually(() => routineNames(beto.uid)).toEqual(["Simple"]);
  await eventually(() => stored(beto.uid, "inbox")).toEqual([]);
  expect(await storedRoutines(beto.uid)).toEqual([
    {
      id: expect.any(String),
      name: "Simple",
      keys: ["createdAt", "name", "receivedFrom", "stages"],
      createdAt: expect.any(String),
      exercises: [SUPERSET_LINES],
      groups: undefined,
    },
  ]);

  // An edit that groups and then ungroups again leaves no groups key behind.
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: `Edit ${iso("Simple")}`, exact: true }).click();
  await page
    .getByRole("button", { name: `Group with next (${iso("Press banca")})`, exact: true })
    .click();
  await page.getByRole("button", { name: "Ungroup (Superset A)", exact: true }).click();
  await page.getByRole("textbox", { name: "Routine name" }).fill("Simple B");
  await page.getByRole("button", { name: "Save changes" }).click();
  await eventually(() => routineNames(ana.uid)).toEqual(["Simple B"]);
  expect((await storedRoutines(ana.uid))[0]?.keys).toEqual(["createdAt", "name", "stages"]);
});
