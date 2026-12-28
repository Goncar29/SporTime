import { useSyncExternalStore } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { TimerController } from "../../timer/application/timerController";
import { formatClock } from "../../timer/domain/format";
import { GymLock } from "../../timer/ui/GymLock";

interface RestGymLockProps {
  /** The rest shown locked; null while unlocked, or with no rest going on. */
  rest: TimerController | null;
  /** What follows the rest, like "Next: Row". */
  next: string;
  onUnlock: () => void;
}

const nothing = () => () => undefined;

/**
 * A training's rest in gym mode (gym-mode S2, S10). It only shows the rest, which its countdown in
 * the page keeps going; it stays when the rest is over, to cover the page from a touch on its way.
 */
export function RestGymLock({ rest, next, onUnlock }: RestGymLockProps) {
  const { t } = useI18n();
  const view = useSyncExternalStore(rest?.subscribe ?? nothing, () => rest?.getView() ?? null);
  return (
    <GymLock
      as="div"
      face={
        view && {
          phase: "rest",
          name: t.resting,
          clock: formatClock(view.phaseRemainingMs ?? 0, "ceil"),
          next,
          positionMs: view.positionMs,
        }
      }
      onUnlock={onUnlock}
    />
  );
}
