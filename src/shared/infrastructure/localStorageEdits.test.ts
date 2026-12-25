import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createLocalStorageEdits, type SessionEnds } from "./localStorageRemovals";

const EDIT = { id: "x", edited: { name: "2" }, was: [{ name: "1" }], mark: "m", given: false };
const NOTICE = { id: "x", name: "1", why: "changed" as const };
const keys = () => Object.keys(localStorage).sort((a, b) => (a < b ? -1 : 1));

describe("the edits held on this device, and those not made (durable-edits D2, S4)", () => {
  let signedOut = false;
  let last = "";
  const ends: SessionEnds = { signedOutSinceLoad: () => signedOut, lastSignOut: () => last };
  const open = (given: SessionEnds | undefined = ends) =>
    createLocalStorageEdits("app.edits.u1", "app.unmade.u1", given);
  beforeEach(() => {
    localStorage.clear();
    signedOut = false;
    last = "";
  });

  it("each lies under a key of its own, and another page reads them back", () => {
    const { edits, unmade } = open();
    edits.put?.({ id: "x", draft: EDIT });
    unmade.put?.({ id: "x", draft: NOTICE });
    expect(keys()).toEqual(["app.edits#x.u1", "app.unmade#x.u1"]);
    expect(open().edits.load()).toEqual([{ id: "x", draft: EDIT }]);
    expect(open().unmade.load()).toEqual([{ id: "x", draft: NOTICE }]);
  });

  it("a notice that cannot be read is erased", () => {
    for (const draft of [
      { ...NOTICE, why: "else" },
      { ...NOTICE, id: "y" },
      { ...NOTICE, name: 1 },
      { ...NOTICE, finishedAt: "today" },
      null,
    ]) {
      localStorage.setItem(
        "app.unmade#x.u1",
        JSON.stringify({ id: "x", draft: draft && { ...draft, since: "" } }),
      );
      expect(open().unmade.load(), JSON.stringify(draft)).toEqual([]);
      expect(keys()).toEqual([]);
    }
  });

  it("a discard erases both, and a notice that comes after it is not kept, until an edit is made", () => {
    const { edits, unmade, discard } = open();
    edits.put?.({ id: "x", draft: EDIT });
    unmade.put?.({ id: "x", draft: NOTICE });
    const session = edits.session();
    discard();
    expect(keys()).toEqual([]);
    expect(edits.session()).not.toBe(session);
    unmade.put?.({ id: "x", draft: NOTICE });
    expect(keys()).toEqual([]);
    // As after a deletion that failed.
    edits.put?.({ id: "x", draft: EDIT });
    unmade.put?.({ id: "x", draft: NOTICE });
    expect(keys()).toHaveLength(2);
  });

  it("nothing is kept once the account signed out in another tab, and what was ends with it", () => {
    const { edits, unmade } = open();
    edits.put?.({ id: "x", draft: EDIT });
    unmade.put?.({ id: "x", draft: NOTICE });
    signedOut = true;
    last = "another";
    expect([edits.load(), unmade.load()]).toEqual([[], []]);
    edits.remove?.("x");
    unmade.remove?.("x");
    edits.put?.({ id: "x", draft: EDIT });
    unmade.put?.({ id: "x", draft: NOTICE });
    expect(keys()).toEqual([]);
  });

  it("says that nobody can tell what became of an edit while the account is being deleted, or unasked", () => {
    expect(open({ ...ends, beingDeleted: () => true }).edits.session()).toBeNull();
    expect(createLocalStorageEdits("a.u1", "b.u1").edits.session()).toBeNull();
    expect(open().edits.session()).not.toBeNull();
  });
});
