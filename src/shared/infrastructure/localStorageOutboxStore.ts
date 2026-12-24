import type { OutboxStore, Pending } from "../application/outbox";

function isPending(value: unknown): value is Pending<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string" &&
    "draft" in value
  );
}

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}

/** A write as it is kept under its own key; null when it cannot be read. */
export function parsePending(text: string | null): Pending<unknown> | null {
  const value = parse(text);
  return isPending(value) ? value : null;
}

/** The start and the end of the names a store under `key` keeps its writes by, around each id. */
function itemKeyParts(key: string) {
  const lastDot = key.lastIndexOf(".");
  return {
    head: `${lastDot < 0 ? key : key.slice(0, lastDot)}#`,
    tail: lastDot < 0 ? "" : key.slice(lastDot),
  };
}

/** Where the store under `key` keeps one write. */
export function outboxItemKey(key: string, id: string): string {
  const { head, tail } = itemKeyParts(key);
  return `${head}${id}${tail}`;
}

/** The id of the write the store under `key` keeps in `name`; null when it keeps none there. */
export function outboxItemId(key: string, name: string): string | null {
  const { head, tail } = itemKeyParts(key);
  if (!name.startsWith(head) || !name.endsWith(tail)) return null;
  return name.slice(head.length, name.length - tail.length);
}

/** Whether `name` is one of the keys of the store under `key`. */
export function isOutboxKey(key: string, name: string): boolean {
  return name === key || outboxItemId(key, name) !== null;
}

/**
 * Tabs of one browser share this storage and can read it a moment late, so every write sits
 * under its own key: a tab adding, editing or dropping one never rewrites another's. The key
 * given holds the whole list as earlier versions stored it, which is still read. Every key of
 * the store starts like the key given and ends with its last segment, the account's id.
 * Blocked storage only costs surviving a reload: this page still keeps what it holds.
 */
export function createLocalStorageOutboxStore<Draft>(key: string): OutboxStore<Draft> {
  let fallback: Pending<Draft>[] | null = null;
  const { head, tail } = itemKeyParts(key);
  const itemKey = (id: string) => outboxItemKey(key, id);

  const list = (): Pending<Draft>[] => {
    const parsed = parse(localStorage.getItem(key));
    return Array.isArray(parsed) ? (parsed.filter(isPending) as Pending<Draft>[]) : [];
  };

  const itemKeys = () =>
    Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? "").filter(
      (name) => name.startsWith(head) && name.endsWith(tail),
    );

  const items = (): Pending<Draft>[] => {
    const byId = new Map(list().map((item) => [item.id, item]));
    itemKeys().forEach((name) => {
      const value = parse(localStorage.getItem(name));
      if (isPending(value) && itemKey(value.id) === name)
        byId.set(value.id, value as Pending<Draft>);
    });
    return [...byId.values()];
  };

  const save = (next: Pending<Draft>[]) => {
    try {
      itemKeys().forEach((name) => {
        localStorage.removeItem(name);
      });
      if (next.length === 0) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
      fallback = null;
    } catch {
      fallback = next;
    }
  };

  const load = () => {
    if (fallback) return fallback;
    try {
      return items();
    } catch {
      return [];
    }
  };

  return {
    load,
    save,
    put(item) {
      if (fallback) {
        save([...fallback.filter(({ id }) => id !== item.id), item]);
        return;
      }
      try {
        localStorage.setItem(itemKey(item.id), JSON.stringify(item));
      } catch {
        fallback = [...load().filter(({ id }) => id !== item.id), item];
      }
    },
    remove(id) {
      if (fallback) {
        save(fallback.filter((item) => item.id !== id));
        return;
      }
      try {
        localStorage.removeItem(itemKey(id));
        // Only what an earlier version stored is rewritten as a whole.
        const stored = list();
        if (!stored.some((item) => item.id === id)) return;
        const rest = stored.filter((item) => item.id !== id);
        if (rest.length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(rest));
      } catch {
        fallback = load().filter((item) => item.id !== id);
      }
    },
  };
}
