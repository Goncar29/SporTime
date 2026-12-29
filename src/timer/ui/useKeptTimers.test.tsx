import { useEffect } from "react";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import type { TimerInProgressStore } from "../application/ports";
import { finishKept, type KeptTimer } from "../domain/keptTimer";
import { createSession } from "../domain/session";
import { useKeptTimers } from "./useKeptTimers";

/** A Tabata that finished, whose page closed before the history had it. */
const CUT_SHORT: KeptTimer = finishKept({
  id: "run1",
  page: "closed",
  startedAt: 1_000,
  config: defaultConfig("tabata"),
  session: { ...createSession(), status: "running", anchorAt: 1_000 },
});

it("one cut short is recorded once, though it is read again before that is told (gym-mode D3)", () => {
  let changedElsewhere: () => void = () => undefined;
  const store: TimerInProgressStore = {
    // Each read makes new objects, as from the device.
    loadAll: () => [structuredClone(CUT_SHORT)],
    save: vi.fn(),
    erase: vi.fn(),
    eraseAll: vi.fn(),
    hold: () => () => undefined,
    whenFree(_id, onFree) {
      onFree();
      return () => undefined;
    },
    subscribe(listener) {
      changedElsewhere = listener;
      return () => undefined;
    },
  };
  const recordings: string[] = [];

  function Recorder() {
    const { cutShort, recorded } = useKeptTimers(store);
    useEffect(() => {
      // One would go on for ever, recording it each time.
      if (cutShort.length === 0 || recordings.length > 3) return;
      recordings.push(...cutShort.map(({ id }) => id));
      // Another tab changed one just before: read again, and not drawn yet.
      changedElsewhere();
      recorded(cutShort);
    }, [cutShort, recorded]);
    return null;
  }
  render(<Recorder />);

  expect(recordings).toEqual(["run1"]);
});
