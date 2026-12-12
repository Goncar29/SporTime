import { useEffect, useRef, useState } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { DownloadFile } from "../../shared/ui/downloadFile";
import { reportStoreFailure, storeFailureMessage } from "../../shared/ui/storeFailure";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import {
  buildHistoryCsv,
  buildHistoryJson,
  exportFileName,
  type ExportExtension,
} from "../domain/export";
import styles from "./ExportScreen.module.css";

const MIME: Record<ExportExtension, string> = {
  csv: "text/csv;charset=utf-8",
  json: "application/json",
};

type ExportState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "done"; sessions: number }
  | { kind: "failed"; message: string };

interface ExportScreenProps {
  log: Pick<HistoryLog, "listAll">;
  download: DownloadFile;
  /** The moment of the export, which names the file and stamps the JSON (D3, D4). */
  now: () => number;
  onBack: () => void;
}

/**
 * Downloads every session of the history as CSV or JSON (S1, S4, D7), read from the server,
 * so it needs a connection.
 */
export function ExportScreen({ log, download, now, onBack }: ExportScreenProps) {
  const { t, language } = useI18n();
  const [state, setState] = useState<ExportState>({ kind: "idle" });
  const reading = state.kind === "reading";
  /** Whether the page is still open; a read that ends after leaving it is ignored. */
  const open = useRef(true);
  /**
   * The sessions read on this visit, so the other format does not read them again; kept with
   * the history they came from, so another history (another account) is always read anew,
   * even when a read of the previous one ends after the change.
   */
  const read = useRef<{ log: typeof log; entries: HistoryEntry[] } | null>(null);

  /** The history the page shows now; a read of an earlier one is never downloaded. */
  const latest = useRef(log);
  useEffect(() => {
    latest.current = log;
  }, [log]);

  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const exportAs = async (extension: ExportExtension) => {
    setState({ kind: "reading" });
    try {
      const source = log;
      const entries = read.current?.log === source ? read.current.entries : await source.listAll();
      if (!open.current) return;
      if (latest.current !== source) {
        // The history changed (another account) while reading: nothing of the old one is saved.
        setState({ kind: "idle" });
        return;
      }
      read.current = { log: source, entries };
      if (entries.length > 0) {
        const at = now();
        const text =
          extension === "csv"
            ? buildHistoryCsv(entries, language, {
                columns: t.exportColumns,
                routine: t.exportRoutine,
                timer: t.exportTimer,
                mode: (mode) => t.modes[mode].label,
              })
            : buildHistoryJson(entries, at);
        download(exportFileName(new Date(at), extension), text, MIME[extension]);
      }
      setState({ kind: "done", sessions: entries.length });
    } catch (error) {
      // Logged even after leaving the page: slow, abandoned reads are the ones worth knowing.
      const kind = reportStoreFailure("Exporting the history", error);
      if (!open.current) return;
      setState({ kind: "failed", message: storeFailureMessage(t, kind, t.exportFailed) });
    }
  };

  return (
    <main className={accountStyles.page}>
      <header className={accountStyles.header}>
        <h1 className={accountStyles.title}>{t.exportData}</h1>
        <button className={accountStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <section className={accountStyles.section}>
        <p className={accountStyles.body}>{t.exportIntro}</p>
        <p className={accountStyles.body}>{t.exportExcelHint}</p>
      </section>
      <div className={styles.actions}>
        {(["csv", "json"] as const).map((extension) => (
          <button
            key={extension}
            className={styles.download}
            disabled={reading}
            onClick={() => {
              void exportAs(extension);
            }}
          >
            {extension === "csv" ? t.downloadCsv : t.downloadJson}
          </button>
        ))}
      </div>
      {state.kind === "failed" ? (
        <p className={accountStyles.error} role="alert">
          {state.message}
        </p>
      ) : (
        state.kind !== "idle" && (
          <p className={styles.status} role="status">
            {state.kind === "reading"
              ? t.exporting
              : state.sessions === 0
                ? t.exportNothing
                : t.exportedSessions(state.sessions)}
          </p>
        )
      )}
    </main>
  );
}
