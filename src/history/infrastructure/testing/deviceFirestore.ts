import { FirebaseError } from "firebase/app";

/**
 * Tests only: one device's Firestore and its server, in memory, behind the same functions as
 * "firebase/firestore". It keeps what the muscle corrections depend on (muscle-map D12): nothing
 * is read or written until the start-up ends, and what was asked before is lost with the page; the
 * cache takes a write at once and the server answers later, or never offline; a listener offline
 * answers from the cache, empty on a device that never synced, and says so in its metadata; a
 * confirmation that changes no document is only told to those who ask for metadata changes.
 *
 * Use it with `vi.mock("firebase/firestore", async () => (await import(...)).firestoreModule)`.
 */

type Data = Record<string, unknown>;
interface Ref {
  path: string;
  id: string;
}
interface Mutation {
  path: string;
  /** Null for a removal. */
  data: Data | null;
  resolve: () => void;
  reject: (error: Error) => void;
}
export interface Snapshot {
  docs: { id: string; data: () => Data }[];
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface Listener {
  path: string;
  metadataChanges: boolean;
  next: (snapshot: Snapshot) => void;
  error: (error: Error) => void;
  /** Whether the server has answered it since this device last came online. */
  synced: boolean;
  toldDocs?: string;
  toldMetadata?: string;
}

const server = new Map<string, Data>();
/** What the device last knew of the server; kept across page loads, like the queue of writes. */
let cache = new Map<string, Data>();
let queue: Mutation[] = [];
let listeners = new Set<Listener>();
let started = true;
let online = true;
/** What this page asked before the start-up ended: only in its memory. */
let waiting: (() => void)[] = [];
/** Counts page loads, so nothing asked by an earlier page still runs. */
let page = 0;
let refused: (path: string) => boolean = () => false;
/** Every write the server took, in order: a path, with "-" first for a removal. */
let taken: string[] = [];
let snapshotsTold = 0;

const ofCollection = (path: string, collection: string) =>
  path.startsWith(`${collection}/`) && !path.slice(collection.length + 1).includes("/");
const idOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function view(): Map<string, Data> {
  const docs = new Map(cache);
  for (const { path, data } of queue) {
    if (data === null) docs.delete(path);
    else docs.set(path, data);
  }
  return docs;
}

function tell(listener: Listener) {
  const docs = [...view()]
    .filter(([path]) => ofCollection(path, listener.path))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const fromCache = !(online && listener.synced);
  // Offline, or once the server answered, an empty list is told; before, it is waited for.
  if (docs.length === 0 && fromCache && online && listener.toldDocs === undefined) return;
  const metadata = { fromCache, hasPendingWrites: queue.length > 0 };
  const newDocs = JSON.stringify(docs);
  const newMetadata = JSON.stringify(metadata);
  const changed =
    newDocs !== listener.toldDocs ||
    (listener.metadataChanges && newMetadata !== listener.toldMetadata);
  if (!changed) return;
  listener.toldDocs = newDocs;
  listener.toldMetadata = newMetadata;
  snapshotsTold += 1;
  listener.next({
    docs: docs.map(([path, data]) => ({ id: idOf(path), data: () => data })),
    metadata,
  });
}

const tellAll = () => {
  [...listeners].forEach((listener) => {
    if (listeners.has(listener)) tell(listener);
  });
};

/** The server answers everything this device sent, in order, and what it listens to. */
function sync() {
  if (!started || !online) return;
  for (const { path, data, resolve, reject } of queue.splice(0)) {
    if (refused(path)) {
      reject(new FirebaseError("permission-denied", "refused"));
      continue;
    }
    if (data === null) server.delete(path);
    else server.set(path, data);
    taken.push(data === null ? `-${path}` : path);
    resolve();
  }
  cache = new Map(server);
  listeners.forEach((listener) => {
    listener.synced = true;
  });
  tellAll();
}

function run(work: () => void) {
  const asked = page;
  const now = () => {
    if (asked === page) work();
  };
  if (started) void Promise.resolve().then(now);
  else waiting.push(now);
}
/** Later than the cache answers a read asked right after a write, as the server does. */
const syncLater = () => {
  const asked = page;
  setTimeout(() => {
    if (asked === page) sync();
  }, 0);
};

const write = ({ path }: Ref, data: Data | null) =>
  new Promise<void>((resolve, reject) => {
    run(() => {
      queue.push({ path, data, resolve, reject });
      tellAll();
      syncLater();
    });
  });

export const firestoreModule = {
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (parent: { path: string }, id: string): Ref => ({ path: `${parent.path}/${id}`, id }),
  serverTimestamp: () => "server time",
  setDoc: (ref: Ref, data: Data) => write(ref, data),
  deleteDoc: (ref: Ref) => write(ref, null),
  getDocFromCache: (ref: Ref) =>
    new Promise((resolve, reject) => {
      run(() => {
        const data = view().get(ref.path);
        const known = data !== undefined || queue.some(({ path }) => path === ref.path);
        if (known) resolve({ exists: () => data !== undefined, data: () => data });
        else reject(new FirebaseError("unavailable", "not in the cache"));
      });
    }),
  onSnapshot(query: { path: string }, ...given: unknown[]) {
    const metadataChanges =
      typeof given[0] !== "function" &&
      (given.shift() as { includeMetadataChanges?: boolean }).includeMetadataChanges === true;
    const [next, error] = given as [Listener["next"], Listener["error"]];
    const listener: Listener = { path: query.path, metadataChanges, next, error, synced: false };
    listeners.add(listener);
    run(() => {
      if (!listeners.has(listener)) return;
      tell(listener);
      syncLater();
    });
    return () => {
      listeners.delete(listener);
    };
  },
};

/** What a test does to the device, the network and the server. */
export const device = {
  /** A new device, online and started, with nothing on the server. */
  reset() {
    page += 1;
    server.clear();
    cache = new Map();
    queue = [];
    listeners = new Set();
    waiting = [];
    started = true;
    online = true;
    refused = () => false;
    taken = [];
    snapshotsTold = 0;
  },
  /** The page goes; with `stalled`, the next one's start-up waits for `start`. */
  reload({ stalled = false } = {}) {
    page += 1;
    listeners = new Set();
    waiting = [];
    // The queue is sent again by the next page, but nobody there hears its answers.
    queue.forEach((mutation) => {
      mutation.resolve = () => undefined;
      mutation.reject = () => undefined;
    });
    started = !stalled;
    if (started) syncLater();
  },
  start() {
    started = true;
    waiting.splice(0).forEach((work) => {
      work();
    });
    syncLater();
  },
  whenStarted: () =>
    new Promise<boolean>((resolve) => {
      run(() => {
        resolve(true);
      });
    }),
  goOffline() {
    online = false;
    listeners.forEach((listener) => {
      listener.synced = false;
    });
    if (started) tellAll();
  },
  goOnline() {
    online = true;
    syncLater();
  },
  /** Every live listener fails, and stops for good. */
  failReads() {
    const failed = [...listeners];
    listeners.clear();
    failed.forEach(({ error }) => {
      error(new FirebaseError("permission-denied", "refused"));
    });
  },
  /** Which paths the server refuses to write from now on. */
  refuse(which: (path: string) => boolean) {
    refused = which;
  },
  /** Another device's change, or what the server had all along. */
  serverSets(path: string, data: Data | null) {
    if (data === null) server.delete(path);
    else server.set(path, data);
    syncLater();
  },
  stored: (path: string) => server.get(path),
  taken: () => [...taken],
  snapshotsTold: () => snapshotsTold,
};
