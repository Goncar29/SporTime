import { expect, type BrowserContext, type Page, type Route } from "@playwright/test";
import { openBody, openTab } from "../e2e/helpers";

export { openBody, openTab };

const DOCUMENTS = "127.0.0.1:8080/v1/projects/demo-sportime/databases/(default)/documents";
const EMULATOR_CALLS = /127\.0\.0\.1:(8080|9099)/;

/** Firestore's REST encoding of a value; only the kinds these tests read. */
interface StoredValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  mapValue?: { fields?: Record<string, StoredValue> };
  arrayValue?: { values?: StoredValue[] };
}

interface StoredDocument {
  /** The full path, which ends with the document's id. */
  name: string;
  fields: Record<string, StoredValue>;
}

/** Reads what the server really holds, bypassing the rules and the page. */
export async function stored(
  uid: string,
  kind:
    | "workouts"
    | "history"
    | "routines"
    | "contacts"
    | "inbox"
    | "blocked"
    | "bodyLog"
    | "exerciseMuscles"
    | "weightSteps",
): Promise<StoredDocument[]> {
  const response = await fetch(`http://${DOCUMENTS}/users/${uid}/${kind}?pageSize=300`, {
    headers: { Authorization: "Bearer owner" },
  });
  const body = (await response.json()) as { documents?: StoredDocument[] };
  return body.documents ?? [];
}

/** The directory entry the server holds under a normalized email, or null when there is none. */
export async function storedEntry(email: string): Promise<Record<string, StoredValue> | null> {
  const response = await fetch(`http://${DOCUMENTS}/directory/${encodeURIComponent(email)}`, {
    headers: { Authorization: "Bearer owner" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
  return ((await response.json()) as StoredDocument).fields;
}

/**
 * Writes a document of string fields at a path under `documents`, bypassing the rules and the
 * page, as data the app did not write itself.
 */
export async function writeStored(path: string, fields: Record<string, string>) {
  const response = await fetch(`http://${DOCUMENTS}/${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [key, { stringValue: value }]),
      ),
    }),
  });
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
}

/** A value in Firestore's REST encoding: strings, whole numbers and maps of them. */
export type WritableValue = string | number | { [key: string]: WritableValue };

const encode = (value: WritableValue): StoredValue =>
  typeof value === "string"
    ? { stringValue: value }
    : typeof value === "number"
      ? { integerValue: String(value) }
      : { mapValue: { fields: encodeFields(value) } };

const encodeFields = (fields: { [key: string]: WritableValue }) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)]));

/** The server's own limit on writes per commit. */
const WRITES_PER_COMMIT = 500;

/**
 * Writes many documents of a user's collection at once, bypassing the rules and the page, in
 * commits of 500: thousands of documents take seconds, not one request each.
 */
export async function writeStoredMany(
  uid: string,
  kind: "history",
  documents: readonly { id: string; fields: { [key: string]: WritableValue } }[],
) {
  for (let start = 0; start < documents.length; start += WRITES_PER_COMMIT) {
    const writes = documents.slice(start, start + WRITES_PER_COMMIT).map(({ id, fields }) => ({
      update: {
        name: `projects/demo-sportime/databases/(default)/documents/users/${uid}/${kind}/${id}`,
        fields: encodeFields(fields),
      },
    }));
    const response = await fetch(`http://${DOCUMENTS}:commit`, {
      method: "POST",
      headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({ writes }),
    });
    if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
  }
}

/** The ids of every document the server holds in a user's collection, through all its pages. */
export async function storedIds(uid: string, kind: "history"): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  do {
    const response = await fetch(
      `http://${DOCUMENTS}/users/${uid}/${kind}?pageSize=300&mask.fieldPaths=finishedAt` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""),
      { headers: { Authorization: "Bearer owner" } },
    );
    if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
    const body = (await response.json()) as {
      documents?: StoredDocument[];
      nextPageToken?: string;
    };
    ids.push(...(body.documents ?? []).map(({ name }) => name.split("/").pop() ?? ""));
    pageToken = body.nextPageToken ?? "";
  } while (pageToken);
  return ids;
}

/** Deletes a stored document as another device would, bypassing the rules and the page. */
export async function deleteStored(documentName: string) {
  const response = await fetch(`http://127.0.0.1:8080/v1/${documentName}`, {
    method: "DELETE",
    headers: { Authorization: "Bearer owner" },
  });
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
}

/** Asks the Auth emulator directly, so a page that merely looks signed out cannot pass. */
export async function accountExists(uid: string): Promise<boolean> {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-sportime/accounts:lookup",
    {
      method: "POST",
      headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({ localId: [uid] }),
    },
  );
  if (!response.ok) throw new Error(`Auth emulator answered ${response.status}`);
  const body = (await response.json()) as { users?: unknown[] };
  return (body.users?.length ?? 0) > 0;
}

export const storedNames = async (uid: string) =>
  (await stored(uid, "workouts"))
    .map(({ fields }) => fields.name?.stringValue)
    .sort((a = "", b = "") => (a < b ? -1 : a > b ? 1 : 0));

/** A new account each time: a late write from one test can never reach another. */
let accounts = 0;
export const uniqueName = (name: string) => `${name}-${Date.now()}-${++accounts}`;

/**
 * Waits until the service worker serves the page: before that, a reload offline has nothing to load
 * the app from. Every test that reloads offline needs it, by itself or through signIn.
 */
export async function readyOffline(page: Page) {
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

export async function signIn(page: Page, name: string): Promise<string> {
  const uid = await signInAs(await openedPage(page), uniqueName(name));
  await readyOffline(page);
  return uid;
}

/** The emulator's first write after starting can take many seconds on a slow machine. */
export const eventually = <T>(read: () => Promise<T>) => expect.poll(read, { timeout: 60_000 });

export const startButton = (page: Page) => page.getByRole("button", { name: /^Start/ });
export const savedButton = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

export async function saveWorkout(page: Page, name: string) {
  await openTab(page, "Timer");
  await page.getByRole("textbox", { name: "Workout name" }).fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

export async function finishStopwatch(page: Page) {
  await openTab(page, "Timer");
  await page.getByRole("button", { name: /^Stopwatch/ }).click();
  await startButton(page).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "New workout" }).click();
}

/** Calls hang with `navigator.onLine` still true, like a stalled gym network. */
export const stallNetwork = (context: BrowserContext) =>
  context.route(EMULATOR_CALLS, () => undefined);
export const restoreNetwork = (context: BrowserContext) => context.unroute(EMULATOR_CALLS);

const WRITES = /\/Write\/channel/;

/**
 * Holds every request that carries writes to the server until `release`, which lets them go on
 * as they were, so the writes then reach the server when the test decides.
 */
export async function holdWrites(context: BrowserContext) {
  const held: Route[] = [];
  await context.route(WRITES, (route) => {
    held.push(route);
  });
  return {
    async release() {
      await context.unroute(WRITES);
      await Promise.all(held.splice(0).map((route) => route.continue().catch(() => undefined)));
    },
  };
}

/** Writes this browser's Firestore still holds to send, from every tab (its "mutations" store). */
export const queuedWrites = (page: Page) =>
  page.evaluate(async () => {
    let count = 0;
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith("firestore/")) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error("Could not open the cache"));
        };
      });
      if (db.objectStoreNames.contains("mutations")) {
        count += await new Promise<number>((resolve, reject) => {
          const request = db.transaction("mutations").objectStore("mutations").count();
          request.onsuccess = () => {
            resolve(request.result);
          };
          request.onerror = () => {
            reject(new Error("Could not read the cache"));
          };
        });
      }
      db.close();
    }
    return count;
  });

/**
 * True when leaving the page now would make the browser ask first. A synthetic event, so no
 * dialog opens; the page's own handler decides as it would for a real close or reload.
 */
export const asksBeforeLeaving = (page: Page) =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

/** A body log day as the server holds it: its id, date and whole-number values, without updatedAt. */
export type StoredBodyDay = { id: string; date?: string } & Record<string, number | string>;

/** What the server holds as a user's body log, newest day first. */
export const storedBody = async (uid: string): Promise<StoredBodyDay[]> =>
  (await stored(uid, "bodyLog"))
    .map(({ name, fields }) => {
      const day: StoredBodyDay = { id: name.split("/").pop() ?? "" };
      for (const [key, value] of Object.entries(fields)) {
        if (key === "updatedAt") continue;
        day[key] =
          value.integerValue === undefined
            ? (value.stringValue ?? "?")
            : Number(value.integerValue);
      }
      return day;
    })
    .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

const BODY_FIELDS = [
  "Weight (kg)",
  "Waist (cm)",
  "Chest (cm)",
  "Hips (cm)",
  "Arm (cm)",
  "Thigh (cm)",
];

/**
 * Fills the open "My body" form for a day and saves it: `values` by field label, like
 * `{ "Weight (kg)": "80" }`; fields not named are left empty.
 */
export async function saveBodyDay(page: Page, date: string, values: Record<string, string>) {
  await page.getByLabel("Date", { exact: true }).fill(date);
  for (const label of BODY_FIELDS) {
    await page.getByRole("textbox", { name: label, exact: true }).fill(values[label] ?? "");
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

/**
 * Signs in to the Auth emulator over REST as `{name}@example.com`, the way `signInForTest` does,
 * and returns that user's ID token: requests made with it are checked by the security rules.
 */
export async function idTokenFor(name: string): Promise<{ uid: string; idToken: string }> {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestUri: "http://localhost",
        postBody: `id_token=${encodeURIComponent(
          JSON.stringify({ sub: name, name, email: `${name}@example.com`, email_verified: true }),
        )}&providerId=google.com`,
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok) throw new Error(`Auth emulator answered ${response.status}`);
  const body = (await response.json()) as { localId: string; idToken: string };
  return { uid: body.localId, idToken: body.idToken };
}

/** A field value in Firestore's REST encoding, including floats and lists, for hand-crafted writes. */
export type RawValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { arrayValue: { values: RawValue[] } };

/**
 * Writes one document as a signed-in user would, through the security rules, with `updatedAt`
 * set to the server's time like the app does; answers the HTTP status.
 */
export async function writeAs(idToken: string, path: string, fields: Record<string, RawValue>) {
  const response = await fetch(`http://${DOCUMENTS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `projects/demo-sportime/databases/(default)/documents/${path}`,
            fields,
          },
          updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }],
        },
      ],
    }),
  });
  return response.status;
}

const textList = (values: string[]): RawValue => ({
  arrayValue: { values: values.map((stringValue) => ({ stringValue })) },
});

/**
 * Sets an exercise's muscles, by its key, as the account `idToken` belongs to and through the
 * security rules; "owner" stands for the emulator's own token, which bypasses them.
 */
export async function setMuscles(
  idToken: string,
  uid: string,
  exercise: string,
  primary: string[],
  secondary: string[] = [],
) {
  const status = await writeAs(idToken, `users/${uid}/exerciseMuscles/${exercise}`, {
    primary: textList(primary),
    secondary: textList(secondary),
  });
  if (status !== 200) throw new Error(`Firestore emulator answered ${status}`);
}

/** The muscles the server holds as set by a user, by exercise key: primary, then secondary. */
export const storedMuscles = async (uid: string) =>
  Object.fromEntries(
    (await stored(uid, "exerciseMuscles")).map(({ name, fields }) => [
      name.split("/").pop() ?? "",
      [fields.primary, fields.secondary].map((list) =>
        (list?.arrayValue?.values ?? []).map(({ stringValue }) => stringValue),
      ),
    ]),
  );

/**
 * Leaves on this device what an earlier visit may have: a correction not sent yet and the key of
 * one the server refused. Answers their storage keys.
 */
export const leaveMusclesOnDevice = (page: Page, uid: string) =>
  page.evaluate((who) => {
    const outbox = "sportime.outbox.exerciseMuscles";
    const draft = { key: "remo", primary: ["upperBack"], secondary: ["biceps"] };
    localStorage.setItem(`${outbox}#remo.${who}`, JSON.stringify({ id: "remo", draft }));
    localStorage.setItem(`${outbox}.${who}.refused`, JSON.stringify(["curl"]));
    return Object.keys(localStorage).filter((name) => name.startsWith(outbox));
  }, uid);

/** Every storage key of the corrections' outbox on this device, of any account. */
export const musclesOnDevice = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.exerciseMuscles")),
  );

/** Sets an exercise's weight step, by its key, like `setMuscles`. */
export async function setWeightStep(
  idToken: string,
  uid: string,
  exercise: string,
  step: number,
  unit: "kg" | "lb" = "kg",
) {
  const status = await writeAs(idToken, `users/${uid}/weightSteps/${exercise}`, {
    step: Number.isInteger(step) ? { integerValue: String(step) } : { doubleValue: step },
    unit: { stringValue: unit },
  });
  if (status !== 200) throw new Error(`Firestore emulator answered ${status}`);
}

/** The weight steps the server holds as set by a user, by exercise key, like "2.5kg". */
export const storedWeightSteps = async (uid: string) =>
  Object.fromEntries(
    (await stored(uid, "weightSteps")).map(({ name, fields: { step, unit } }) => [
      name.split("/").pop() ?? "",
      `${step?.doubleValue ?? step?.integerValue}${unit?.stringValue}`,
    ]),
  );

/**
 * Leaves on this device what an earlier visit may have: the step of remo not sent yet, the removal
 * of press banca's neither, and the key of one the server refused. Answers their storage keys.
 */
export const leaveWeightStepsOnDevice = (page: Page, uid: string) =>
  page.evaluate((who) => {
    const outbox = "sportime.outbox.weightSteps";
    const hold = (id: string, draft: object) => {
      localStorage.setItem(`${outbox}#${id}.${who}`, JSON.stringify({ id, draft }));
    };
    hold("remo", { key: "remo", step: 1.5, unit: "lb" });
    hold("press banca", { key: "press banca", removed: true });
    localStorage.setItem(`${outbox}.${who}.refused`, JSON.stringify(["curl"]));
    return Object.keys(localStorage).filter((name) => name.startsWith(outbox));
  }, uid);

/** Every storage key of the weight steps' outbox on this device, of any account. */
export const weightStepsOnDevice = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.weightSteps")),
  );

/**
 * Reads, lists or deletes as a signed-in user would, through the security rules; answers the
 * HTTP status.
 */
export async function requestAs(idToken: string, method: "GET" | "DELETE", path: string) {
  const response = await fetch(`http://${DOCUMENTS}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return response.status;
}

export async function clearEmulatorData() {
  await fetch(
    "http://127.0.0.1:8080/emulator/v1/projects/demo-sportime/databases/(default)/documents",
    { method: "DELETE" },
  );
}

export const googleButton = (page: Page) =>
  page.getByRole("button", { name: "Continue with Google" });

/** Adds the welcome tour to what this device was already shown, and changes nothing else. */
const markTourSeen = (page: Page) =>
  page.evaluate(() => {
    const key = "sportime.help";
    const kept = JSON.parse(localStorage.getItem(key) ?? "{}") as { tips?: string[] };
    const tips = [...new Set([...(kept.tips ?? []), "welcome-tour"])];
    localStorage.setItem(key, JSON.stringify({ ...kept, tips }));
  });

/**
 * Signs in on a page that is already open, without loading it again. Every account here is created
 * right then, so its device is marked as having seen the welcome tour: only `welcome-tour.spec.ts`,
 * which is about it, signs in as `signInAsNew` does.
 */
export async function signInAs(page: Page, name: string): Promise<string> {
  await markTourSeen(page);
  return signInAsNew(page, name);
}

/** The same, on a device that never saw the welcome tour, which then shows over the app. */
export async function signInAsNew(page: Page, name: string): Promise<string> {
  await page.evaluate((who) => window.signInForTest(who), name);
  await expect(startButton(page)).toBeVisible();
  const uid = await page.evaluate(() => window.currentUidForTest());
  if (!uid) throw new Error("Sign-in reported no user");
  return uid;
}

/** Marks the page that is loaded now, so `reloaded` can tell a fresh one from it. */
export const markPage = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { beforeReload?: boolean }).beforeReload = true;
  });

/** Settles once the marked page was replaced by a freshly loaded one, ready to sign in. */
export const reloaded = (page: Page) =>
  expect
    .poll(
      () =>
        page
          .evaluate(() => !("beforeReload" in window) && "signInForTest" in window)
          .catch(() => false),
      { timeout: 60_000 },
    )
    .toBe(true);

/** Signs out with nothing left to send: the page erases the account and reloads. */
export async function signOut(page: Page) {
  await openTab(page, "Profile");
  await markPage(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
}

/** A signed-in test account; the emulator's email is `{name}@example.com`. */
export interface Account {
  name: string;
  email: string;
  uid: string;
}

/** Opens the app on a page, ready to sign in. */
export const openedPage = async (page: Page) => {
  await page.goto("/");
  await page.waitForFunction(() => "signInForTest" in window);
  return page;
};

/** Signs in a new account on an open page; the emulator's email is `{name}@example.com`. */
export async function newAccount(page: Page, who: string): Promise<Account> {
  const name = uniqueName(who);
  const uid = await signInAs(page, name);
  return { name, email: `${name}@example.com`, uid };
}

/** What the server holds under an email in the directory, or null. */
export const directoryEntry = async (email: string) => {
  const fields = await storedEntry(email);
  return (
    fields && {
      uid: fields.uid?.stringValue,
      name: fields.name?.stringValue,
      photo: fields.photo?.stringValue,
    }
  );
};

/** What the server holds as the account's contacts, each under its document id. */
export const storedContacts = async (uid: string) =>
  (await stored(uid, "contacts")).map(({ name, fields }) => ({
    id: name.split("/").pop(),
    uid: fields.uid?.stringValue,
    name: fields.name?.stringValue,
    photo: fields.photo?.stringValue,
    email: fields.email?.stringValue,
  }));

export const contactOf = ({ uid, name, email }: Account) => ({
  id: uid,
  uid,
  name,
  photo: "",
  email,
});
export const entryOf = ({ uid, name }: Account) => ({ uid, name, photo: "" });

export const findMe = (page: Page) =>
  page.getByRole("switch", { name: "Let people find me by email" });
export const contactsItem = (page: Page) => page.getByRole("button", { name: /^Contacts/ });

export async function openContacts(page: Page) {
  await openTab(page, "Profile");
  await contactsItem(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contacts" })).toBeVisible();
}

export async function addContact(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Contact's email" }).fill(email);
  await page.getByRole("button", { name: "Add", exact: true }).click();
}

export async function deleteAccount(page: Page) {
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Delete account" }).click();
  await markPage(page);
  await page.getByRole("button", { name: "Delete my account" }).click();
  // Sign-in shows as soon as the account is gone; the page reloads once this device's cache is
  // cleared, so anything read from the page waits for that.
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
}

/** Turns on "Let people find me by email" from Profile and waits for the server's entry. */
export async function listMe(page: Page, account: Account) {
  await openTab(page, "Profile");
  await expect(findMe(page)).toBeEnabled();
  await findMe(page).click();
  await eventually(() => directoryEntry(account.email)).toEqual(entryOf(account));
}

/**
 * Signs in a new account, lets people find it by email from Profile, and signs it out again:
 * its directory entry stays on the server, so others can add it.
 */
export async function listedAccount(page: Page, who: string): Promise<Account> {
  const account = await newAccount(page, who);
  await listMe(page, account);
  await signOut(page);
  expect(await directoryEntry(account.email)).toEqual(entryOf(account));
  return account;
}

/** Finds text anywhere in this browser's Firestore cache, including its queue of unsent writes. */
export const cacheContains = (page: Page, text: string) =>
  page.evaluate(async (needle) => {
    const databases = await indexedDB.databases();
    for (const { name } of databases) {
      if (!name?.startsWith("firestore/")) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error("Could not open the cache"));
        };
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const items = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => {
            resolve(request.result as unknown[]);
          };
          request.onerror = () => {
            reject(new Error("Could not read the cache"));
          };
        });
        if (JSON.stringify(items).includes(needle)) {
          db.close();
          return true;
        }
      }
      db.close();
    }
    return false;
  }, text);
