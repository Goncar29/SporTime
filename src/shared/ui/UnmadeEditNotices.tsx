import { useEffect, useState } from "react";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { UnmadeEdit, UnmadeEdits } from "../application/unmadeEdits";
import styles from "./UnmadeEditNotices.module.css";

/**
 * The edits made here that could not be saved and that nobody was told of (durable-edits S4), each
 * until it is dismissed, on the screen that lists its items. Without `edits`, none.
 */
export function UnmadeEditNotices({ edits }: { edits: UnmadeEdits | undefined }) {
  const { t, language } = useI18n();
  const [unmade, setUnmade] = useState<readonly UnmadeEdit[]>([]);
  useEffect(() => edits?.subscribe(setUnmade), [edits]);
  const dates = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

  return unmade.map(({ id, name, finishedAt, why }) => {
    // A routine's name may have been written by whoever sent it, so it is always isolated.
    const item =
      finishedAt === undefined
        ? isolate(name)
        : t.sessionNamed(isolate(name), dates.format(finishedAt));
    return (
      <div key={id} className={styles.notice}>
        <p className={styles.text} role="alert">
          {t.editUnmade(item, why)}
        </p>
        <button
          type="button"
          className={styles.dismiss}
          aria-label={t.dismissEditUnmade(item)}
          onClick={() => {
            edits?.dismiss(id);
          }}
        >
          {t.editUnmadeDismiss}
        </button>
      </div>
    );
  });
}
