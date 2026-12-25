import type { OutboxStore } from "./outbox";

/**
 * Why an edit could not be made: the item was changed or deleted elsewhere since this device knew
 * it, or the server refused the edit.
 */
export type WhyUnmade = "changed" | "gone" | "refused";

/** An edit that in the end was not made, for the user to be told (durable-edits S4). */
export interface UnmadeEdit {
  /** The item's. */
  id: string;
  /** What the item was called before the edit. */
  name: string;
  /** When it finished, for a session of the history. */
  finishedAt?: number;
  why: WhyUnmade;
}

/** The edits not made that nobody was told of yet, in every tab and visit of this device. */
export interface UnmadeEdits {
  /**
   * Tells them at once, then on every change, until the returned function is called. One leaves
   * when it is dismissed, or its item is edited or removed again.
   */
  subscribe: (listener: (edits: UnmadeEdit[]) => void) => () => void;
  /** Lets one go, once the user has been told. */
  dismiss: (id: string) => void;
  /** Keeps one whose own caller heard of it but could not tell the user, as its screen was left. */
  keep: (edit: UnmadeEdit) => void;
}

/** The same for whoever keeps them. */
export interface KeptUnmadeEdits extends UnmadeEdits {
  has: (id: string) => boolean;
}

/** What an edit is refused with when its item was changed elsewhere since this device knew it. */
export const changedElsewhere = () =>
  Object.assign(new Error("The item was changed elsewhere"), { code: "changed-elsewhere" });

export const isUnmadeEdit = (id: string, raw: unknown): raw is UnmadeEdit => {
  if (typeof raw !== "object" || raw === null) return false;
  const edit = raw as Partial<UnmadeEdit>;
  return (
    edit.id === id &&
    typeof edit.name === "string" &&
    ["undefined", "number"].includes(typeof edit.finishedAt) &&
    ["changed", "gone", "refused"].includes(edit.why ?? "")
  );
};

/** Over the place where they are kept, one for each item: the last. */
export function createUnmadeEdits(store: OutboxStore<UnmadeEdit>): KeptUnmadeEdits {
  const listeners = new Set<(edits: UnmadeEdit[]) => void>();
  const load = () => store.load().map(({ draft }) => draft);
  const tell = () => {
    listeners.forEach((listener) => {
      listener(load());
    });
  };
  const has = (id: string) => store.load().some((item) => item.id === id);
  return {
    has,
    subscribe(listener) {
      listeners.add(listener);
      const stopElsewhere = store.subscribe?.(() => {
        listener(load());
      });
      listener(load());
      return () => {
        listeners.delete(listener);
        stopElsewhere?.();
      };
    },
    dismiss(id) {
      if (!has(id)) return;
      store.remove?.(id);
      tell();
    },
    keep(edit) {
      store.put?.({ id: edit.id, draft: edit });
      tell();
    },
  };
}
