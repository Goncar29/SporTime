import { useEffect, useRef, useState, type Ref } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { HelpTopic } from "../domain/helpTopic";
import styles from "./HelpButton.module.css";
import { HelpDialog } from "./HelpDialog";

/** Where a "?" can sit, for the screens that place one. */
export const helpButtonClass = {
  /** Holds a screen's title and its "?", right after it or under it when the title fills the line. */
  titleGroup: styles.titleGroup,
};

interface HelpButtonProps {
  topic: HelpTopic;
  /** Added to the button's classes, to place it next to what it explains. */
  className?: string;
  /** The button itself, for instance to give it the focus once a tip beside it goes. */
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The "?" next to a feature (feature-help D2): named "Help: <topic>", it opens the topic's help,
 * and focus comes back to it when the help closes, even where a click does not focus a button.
 */
export function HelpButton({ topic, className, ref }: HelpButtonProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    // After the dialog's own cleanup, which gives focus to whatever was focused when it opened.
    if (open) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      buttonRef.current?.focus();
    }
  }, [open]);

  return (
    <>
      <button
        ref={(element) => {
          buttonRef.current = element;
          if (typeof ref === "function") ref(element);
          else if (ref) ref.current = element;
        }}
        type="button"
        className={className ? `${styles.button} ${className}` : styles.button}
        aria-label={t.help.open(t.help.topics[topic].title)}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span aria-hidden="true">?</span>
      </button>
      {open && (
        <HelpDialog
          topic={topic}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
