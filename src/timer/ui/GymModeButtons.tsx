import { useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { TapShield } from "../../shared/ui/TapShield";

/** Whether timers and rests open in gym mode (gym-mode S7), and who to tell of a change. */
export interface GymMode {
  on: boolean;
  onChange: (on: boolean) => void;
}

interface GymModeButtonsProps {
  mode: GymMode;
  /** Locks what is running now; without it there is nothing to lock, as while paused. */
  onLock: (() => void) | undefined;
  className: string | undefined;
}

/**
 * The gym mode's own buttons on the usual screen of a timer or a rest (gym-mode S7, S8): one turns
 * it on, which locks; while it is on, unlocked, one locks it again and the other turns it off.
 */
export function GymModeButtons({ mode, onLock, className }: GymModeButtonsProps) {
  const { t } = useI18n();
  /** A double tap on Turn off would turn it on again: it is the same button. */
  const [timesOff, setTimesOff] = useState(0);
  return (
    <>
      {mode.on && onLock && (
        <button type="button" className={className} onClick={onLock}>
          {t.gymMode.lock}
        </button>
      )}
      <button
        type="button"
        className={className}
        onClick={() => {
          if (mode.on) setTimesOff((times) => times + 1);
          else onLock?.();
          mode.onChange(!mode.on);
        }}
      >
        {mode.on ? t.gymMode.turnOff : t.gymMode.enter}
      </button>
      {timesOff > 0 && <TapShield key={timesOff} />}
    </>
  );
}
