import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "./CopyableText.module.css";
import type { CopyText } from "./copyText";

/** How long "Copied" stays shown. */
const COPIED_FOR_MS = 3000;

interface CopyableTextProps {
  /** What is shown and copied. */
  text: string;
  copyText: CopyText;
}

/**
 * Text shown as a button that copies it, so it can be pasted into a message (S9). Says whether
 * it was copied; when the browser refuses, says to select the text, which stays selectable.
 * The button is named by what it shows, the text then "Copy", so saying what is seen finds it
 * (T9 B3).
 */
export function CopyableText({ text, copyText }: CopyableTextProps) {
  const { t } = useI18n();
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
  const shown = useRef<HTMLSpanElement>(null);
  // The latest press wins, so a slow answer to an earlier one cannot overwrite it.
  const attempt = useRef(0);

  useEffect(() => {
    if (outcome !== "copied") return undefined;
    const timer = setTimeout(() => {
      setOutcome(null);
    }, COPIED_FOR_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [outcome]);

  const copy = () => {
    const current = ++attempt.current;
    setOutcome(null);
    copyText(text).then(
      () => {
        if (current === attempt.current) setOutcome("copied");
      },
      () => {
        if (current !== attempt.current) return;
        setOutcome("failed");
        // Selected already, so copying by hand needs one step less.
        if (shown.current) window.getSelection()?.selectAllChildren(shown.current);
      },
    );
  };

  return (
    <div className={styles.copy}>
      <button type="button" className={styles.button} onClick={copy}>
        <bdi ref={shown} className={styles.text}>
          {text}
        </bdi>{" "}
        <span className={styles.label}>
          <svg
            className={styles.icon}
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
          >
            <rect x="8" y="8" width="12" height="12" rx="2" strokeWidth="2" />
            <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" strokeWidth="2" />
          </svg>
          {t.copy}
        </span>
      </button>
      <p className={styles.status} role="status">
        {outcome === "copied" ? t.copied : ""}
      </p>
      {outcome === "failed" && (
        <p className={styles.error} role="alert">
          {t.copyFailed}
        </p>
      )}
    </div>
  );
}
