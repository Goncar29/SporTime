import { FirebaseError } from "firebase/app";

/**
 * Tests only: one device's Firestore and its server, in memory, behind the same functions as
 * "firebase/firestore". It keeps what the muscle corrections depend on (muscle-map D12): nothing
 * is read or written until the start-up ends, and what was asked before is lost with the page; the
 * cache takes a write at once and the server answers later, or never offline; a listener offline
 * answers from the cache, empty on a device that never synced, and says so in its metadata; a
 * confirmation that changes no document is only told to those who ask for metadata changes.
 * Contacts, blocked senders, the body log, the history, workouts and routines run over it too
 * (silent-data-loss D5), with the queries, updates, batches, counts and transactions they use. As
 * in Firestore, a document or a list asked of the server comes with this device's queued writes
 * on top, while a count or a transaction knows only what the server has.
 *
 * Use it with `vi.mock("firebase/firestore", async () => (await import(...)).firestoreModule)`.
 */

type Data = Record<string, unknown>;
interface Ref {
  path: string;
  id: string;
}
interface Query {
  path: string;
  order?: { field: string; descending: boolean };
  most?: number;
  filters?: ((data: Data) => boolean)[];
}
interface Mutation {
  path: string;
  /** Null for a removal. */
  data: Data | null;
  /** Only changes these fields of a document that exists; refused when the server has none. */
  update: boolean;
  /** Every path of its batch, taken or refused together; none when it was written alone. */
  batch?: string[];
  resolve: () => void;
  reject: (error: Error) => void;
}
export interface Snapshot {
  docs: { id: string; data: () => Data }[];
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface Listener extends Query {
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
/** Which collections' new listeners fail too, not only those there when the reads failed. */
let readsFail: (path: string) => boolean = () => false;
/** Reads asked of the server while it takes long to answer; null when it answers at once. */
let slowReads: (() => void)[] | null = null;
/** Each listener started since the device was reset, by its collection or document. */
let listened: string[] = [];
let madeIds = 0;
/** Every write the server took, in order: a path, with "-" first for a removal. */
let taken: string[] = [];
let snapshotsTold = 0;

/** What `serverTimestamp` stands for, stored as it is; a document read from the server has its time. */
const SERVER_TIME = "server time";
class Timestamp {
  constructor(private readonly ms: number) {}
  toMillis() {
    return this.ms;
  }
}
/** When the server took each document's last write. */
const takenAt = new Map<string, number>();
const withServerTimes = (path: string, data: Data | undefined): Data | undefined =>
  data &&
  Object.fromEntries(
    Object.entries(data).map(([field, value]) => [
      field,
      value === SERVER_TIME ? new Timestamp(takenAt.get(path) ?? 0) : value,
    ]),
  );

/** What `deleteField` stands for in an update. */
const DELETED = { deleted: true };
/** A document once its named fields are updated. */
const updated = (stored: Data | undefined, changes: Data): Data =>
  Object.fromEntries(
    Object.entries({ ...stored, ...changes }).filter(([, value]) => value !== DELETED),
  );

const ofCollection = (path: string, collection: string) =>
  path.startsWith(`${collection}/`) && !path.slice(collection.length + 1).includes("/");
const idOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** What was last known of the server, or what it has, with the writes still queued here. */
function view(known: ReadonlyMap<string, Data> = cache): Map<string, Data> {
  const docs = new Map(known);
  for (const { path, data, update } of queue) {
    if (data === null) docs.delete(path);
    else if (!update) docs.set(path, data);
    else if (docs.has(path)) docs.set(path, updated(docs.get(path), data));
  }
  return docs;
}

/** By the query's field, or else by path. */
const compare =
  ({ order }: Query) =>
  ([a, one]: [string, Data], [b, other]: [string, Data]) => {
    const [x, y] = order ? [one[order.field], other[order.field]] : [a, b];
    const ascending = (x as string) < (y as string) ? -1 : (x as string) > (y as string) ? 1 : 0;
    return order?.descending ? -ascending : ascending;
  };

function tell(listener: Listener) {
  const docs = [...view()]
    .filter(([path]) => ofCollection(path, listener.path))
    .sort(compare(listener))
    .slice(0, listener.most);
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
  for (const { path, data, update, batch, resolve, reject } of queue.splice(0)) {
    // The rules read the stored document first, so updating one that is gone is refused as well.
    if ((batch ?? [path]).some((each) => refused(each)) || (update && !server.has(path))) {
      reject(new FirebaseError("permission-denied", "refused"));
      continue;
    }
    if (data === null) server.delete(path);
    else server.set(path, update ? updated(server.get(path), data) : data);
    takenAt.set(path, Date.now());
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

/** Asked of the server, which nobody reaches offline; an answer that throws is a refusal. */
const askServer = <T>(answer: () => T) =>
  new Promise<T>((resolve, reject) => {
    run(() => {
      try {
        if (!online) throw new FirebaseError("unavailable", "offline");
        resolve(answer());
      } catch (error) {
        reject(error as Error);
      }
    });
  });

const write = ({ path }: Ref, data: Data | null, update = false) =>
  new Promise<void>((resolve, reject) => {
    run(() => {
      queue.push({ path, data, update, resolve, reject });
      tellAll();
      syncLater();
    });
  });

export const firestoreModule = {
  Timestamp,
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  /** A document by its path from the database, or by its id in a collection, new without one. */
  doc: (parent: { path?: string }, ...segments: string[]): Ref => {
    const [id = `made-${String(++madeIds)}`] = segments.slice(-1);
    const above = segments.slice(0, -1);
    return { path: [...(parent.path ? [parent.path] : []), ...above, id].join("/"), id };
  },
  query: (from: Query, ...parts: Partial<Query>[]): Query =>
    Object.assign({}, from, ...parts, {
      filters: [from, ...parts].flatMap(({ filters = [] }) => filters),
    }),
  where: (field: string, operator: ">=" | "<", value: number): Partial<Query> => ({
    filters: [
      (data) =>
        operator === "<" ? (data[field] as number) < value : (data[field] as number) >= value,
    ],
  }),
  orderBy: (field: string, direction = "asc"): Partial<Query> => ({
    order: { field, descending: direction === "desc" },
  }),
  limit: (most: number): Partial<Query> => ({ most }),
  serverTimestamp: () => SERVER_TIME,
  deleteField: () => DELETED,
  setDoc: (ref: Ref, data: Data) => write(ref, data),
  updateDoc: (ref: Ref, data: Data) => write(ref, data, true),
  deleteDoc: (ref: Ref) => write(ref, null),
  /** Only deletions, which is what the app batches. */
  writeBatch: () => {
    const paths: string[] = [];
    return {
      delete({ path }: Ref) {
        paths.push(path);
      },
      commit: () =>
        new Promise<void>((resolve, reject) => {
          run(() => {
            paths.forEach((path, index) => {
              const last = index === paths.length - 1;
              const done = last ? { resolve, reject } : { resolve() {}, reject() {} };
              queue.push({ path, data: null, update: false, batch: paths, ...done });
            });
            tellAll();
            syncLater();
          });
        }),
    };
  },
  /** One attempt. Another write of what it read, before it commits, has it refused. */
  runTransaction: async <T>(
    _db: unknown,
    update: (transaction: {
      get: (ref: Ref) => Promise<{ exists: () => boolean }>;
      set: (ref: Ref, data: Data) => void;
    }) => Promise<T>,
  ) => {
    const read = new Map<string, Data | undefined>();
    const sets: [string, Data][] = [];
    const result = await update({
      get: ({ path }) =>
        askServer(() => {
          const data = server.get(path);
          read.set(path, data);
          return { exists: () => data !== undefined };
        }),
      set({ path }, data) {
        sets.push([path, data]);
      },
    });
    await askServer(() => {
      if ([...read].some(([path, data]) => server.get(path) !== data)) {
        throw new FirebaseError("failed-precondition", "changed since it was read");
      }
      if (sets.some(([path]) => refused(path))) {
        throw new FirebaseError("permission-denied", "refused");
      }
      sets.forEach(([path, data]) => {
        server.set(path, data);
        takenAt.set(path, Date.now());
        taken.push(path);
      });
      if (sets.length > 0) syncLater();
    });
    return result;
  },
  /** Knows nothing of the writes queued here. */
  getCountFromServer: (query: Query) =>
    askServer(() => {
      const count = [...server].filter(
        ([path, data]) =>
          ofCollection(path, query.path) && (query.filters ?? []).every((passes) => passes(data)),
      ).length;
      return { data: () => ({ count }) };
    }),
  getDocFromCache: (ref: Ref) =>
    new Promise((resolve, reject) => {
      run(() => {
        const data = view().get(ref.path);
        const known = data !== undefined || queue.some(({ path }) => path === ref.path);
        if (known) resolve({ exists: () => data !== undefined, data: () => data });
        else reject(new FirebaseError("unavailable", "not in the cache"));
      });
    }),
  getDocFromServer: ({ path }: Ref) =>
    new Promise((resolve, reject) => {
      run(() => {
        const answer = () => {
          const stored = view(server).get(path);
          const isQueued = queue.some((each) => each.path === path);
          const data = isQueued ? stored : withServerTimes(path, stored);
          const metadata = { fromCache: false, hasPendingWrites: isQueued };
          if (online) resolve({ exists: () => data !== undefined, data: () => data, metadata });
          else reject(new FirebaseError("unavailable", "offline"));
        };
        if (slowReads) slowReads.push(answer);
        else answer();
      });
    }),
  /** One page with everything there is; nothing here has more than one. */
  getDocsFromServer: (query: Query) =>
    new Promise((resolve, reject) => {
      run(() => {
        const docs = [...view(server)]
          .filter(([path]) => ofCollection(path, query.path))
          .sort(compare(query))
          .slice(0, query.most)
          .map(([path, data]) => ({ id: idOf(path), data: () => data }));
        if (online) resolve({ docs, empty: docs.length === 0 });
        else reject(new FirebaseError("unavailable", "offline"));
      });
    }),
  onSnapshot(query: Query, ...given: unknown[]) {
    const metadataChanges =
      typeof given[0] !== "function" &&
      (given.shift() as { includeMetadataChanges?: boolean }).includeMetadataChanges === true;
    const [next, error] = given as [Listener["next"], Listener["error"]];
    const listener: Listener = { ...query, metadataChanges, next, error, synced: false };
    listeners.add(listener);
    listened.push(query.path);
    run(() => {
      if (!listeners.has(listener)) return;
      if (readsFail(query.path)) {
        listeners.delete(listener);
        error(new FirebaseError("permission-denied", "refused"));
        return;
      }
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
    takenAt.clear();
    cache = new Map();
    queue = [];
    listeners = new Set();
    waiting = [];
    started = true;
    online = true;
    refused = () => false;
    readsFail = () => false;
    slowReads = null;
    listened = [];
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
  /**
   * Every live listener fails, or those of one collection, and stops for good; with `andLater`,
   * so does every new one.
   */
  failReads({ only, andLater = false }: { only?: string; andLater?: boolean } = {}) {
    const fails = (path: string) => only === undefined || path === only;
    readsFail = andLater ? fails : () => false;
    const failed = [...listeners].filter(({ path }) => fails(path));
    failed.forEach((listener) => {
      listeners.delete(listener);
    });
    failed.forEach(({ error }) => {
      error(new FirebaseError("permission-denied", "refused"));
    });
  },
  /** Documents asked of the server wait for `answerServerReads`; the listeners do not. */
  holdServerReads() {
    slowReads = [];
  },
  /** Answers them, and says how many waited. */
  answerServerReads() {
    const waited = slowReads ?? [];
    slowReads = null;
    waited.forEach((answer) => {
      answer();
    });
    return waited.length;
  },
  /** New listeners answer again. */
  allowReads() {
    readsFail = () => false;
  },
  /** How many listeners were started on a collection. */
  reads: (path: string) => listened.filter((each) => each === path).length,
  /** Which paths the server refuses to write from now on. */
  refuse(which: (path: string) => boolean) {
    refused = which;
  },
  /** Another device's change, or what the server had all along. */
  serverSets(path: string, data: Data | null) {
    takenAt.set(path, Date.now());
    if (data === null) server.delete(path);
    else server.set(path, data);
    syncLater();
  },
  stored: (path: string) => server.get(path),
  taken: () => [...taken],
  snapshotsTold: () => snapshotsTold,
};
