import { useEffect, useRef, useState } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import type { BodyLog, BodyUnitsStore } from "../../body/application/ports";
import type { BodyEntry } from "../../body/domain/bodyEntry";
import { parseBodyUnits } from "../../body/domain/units";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { DownloadFile } from "../../shared/ui/downloadFile";
import { reportStoreFailure, storeFailureMessage } from "../../shared/ui/storeFailure";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import {
  bodyExportFileName,
  buildBodyCsv,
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

/** The history as CSV or JSON, or the body log as its own CSV (body log D7). */
type ExportFormat = ExportExtension | "bodyCsv";

type ExportState =
  | { kind: "idle" }
  | { kind: "reading"; format: ExportFormat }
  /** What was read: a count is null for a log the format does not use. */
  | { kind: "done"; sessions: number | null; entries: number | null }
  | { kind: "failed"; message: string };

type BodyReader = Pick<BodyLog, "listAll">;

interface ExportScreenProps {
  log: Pick<HistoryLog, "listAll">;
  /** The body log (body log S9); without it, the JSON has no body entries and no body CSV. */
  body?: BodyReader | undefined;
  /** The kg/cm or lb/in preference for the body CSV (D3); without it, metric. */
  bodyUnits?: Pick<BodyUnitsStore, "get"> | undefined;
  download: DownloadFile;
  /** The moment of the export, which names the file and stamps the JSON (D3, D4). */
  now: () => number;
  onBack: () => void;
}

/** A read that failed, with what to log and the message to show when nothing specific explains it. */
class ReadFailure {
  constructor(
    readonly operation: string,
    readonly fallback: string,
    readonly error: unknown,
  ) {}
}

/** The read's answer, or its failure attributed to it, whatever runs before or after it. */
async function attributed<T>(read: () => Promise<T>, operation: string, fallback: string) {
  try {
    return await read();
  } catch (error) {
    throw new ReadFailure(operation, fallback, error);
  }
}

/** A log's read on this visit, kept with the log it came from. */
interface Read<Log, Entry> {
  log: Log;
  entries: Entry[];
}

/**
 * Downloads every session of the history as CSV or JSON (S1, S4, D7), and the body log as its
 * own CSV and inside the JSON (body log S9, D7), read from the server, so it needs a connection.
 */
export function ExportScreen({ log, body, bodyUnits, download, now, onBack }: ExportScreenProps) {
  const { t, language } = useI18n();
  const [state, setState] = useState<ExportState>({ kind: "idle" });
  const reading = state.kind === "reading";
  /** Whether the page is still open; a read that ends after leaving it is ignored. */
  const open = useRef(true);
  /**
   * Each log's read on this visit, so another format does not read it again; kept with the log
   * it came from, so another log (another account) is always read anew, even when a read of
   * the previous one ends after the change.
   */
  const read = useRef<Read<typeof log, HistoryEntry> | null>(null);
  const bodyRead = useRef<Read<BodyReader, BodyEntry> | null>(null);

  /** The logs the page shows now; a read of an earlier one is never downloaded. */
  const latest = useRef({ log, body });
  useEffect(() => {
    latest.current = { log, body };
  }, [log, body]);

  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const exportAs = async (format: ExportFormat) => {
    setState({ kind: "reading", format });
    const source = log;
    const bodySource = body;
    try {
      let entries: HistoryEntry[] | null = null;
      if (format !== "bodyCsv") {
        entries =
          read.current?.log === source
            ? read.current.entries
            : await attributed(() => source.listAll(), "Exporting the history", t.exportFailed);
        read.current = { log: source, entries };
      }
      let bodyEntries: BodyEntry[] | null = null;
      if (format !== "csv" && bodySource) {
        bodyEntries =
          bodyRead.current?.log === bodySource
            ? bodyRead.current.entries
            : await attributed(
                () => bodySource.listAll(),
                "Exporting the body log",
                t.exportBodyFailed,
              );
        bodyRead.current = { log: bodySource, entries: bodyEntries };
      }
      if (!open.current) return;
      if (latest.current.log !== source || latest.current.body !== bodySource) {
        // A log changed (another account) while reading: nothing of the old one is saved.
        setState({ kind: "idle" });
        return;
      }
      const at = now();
      if (format === "bodyCsv") {
        if (bodyEntries && bodyEntries.length > 0) {
          const units = parseBodyUnits(bodyUnits?.get() ?? null);
          const text = buildBodyCsv(bodyEntries, language, units, {
            date: t.exportColumns.date,
            measure: (measure, unit) => t.bodyField(t.bodyMeasures[measure], unit),
          });
          download(bodyExportFileName(new Date(at), language), text, MIME.csv);
        }
      } else if (entries && (entries.length > 0 || (bodyEntries?.length ?? 0) > 0)) {
        const text =
          format === "csv"
            ? buildHistoryCsv(entries, language, {
                columns: t.exportColumns,
                routine: t.exportRoutine,
                timer: t.exportTimer,
                mode: (mode) => t.modes[mode].label,
              })
            : buildHistoryJson(entries, at, bodyEntries ?? []);
        download(exportFileName(new Date(at), format), text, MIME[format]);
      }
      setState({
        kind: "done",
        sessions: entries?.length ?? null,
        entries: bodyEntries?.length ?? null,
      });
    } catch (caught) {
      // A read answers for its own failure; anything else is the export's.
      const failure =
        caught instanceof ReadFailure
          ? caught
          : new ReadFailure("Exporting", t.exportFailed, caught);
      // Logged even after leaving the page: slow, abandoned reads are the ones worth knowing.
      const kind = reportStoreFailure(failure.operation, failure.error);
      if (!open.current) return;
      setState({ kind: "failed", message: storeFailureMessage(t, kind, failure.fallback) });
    }
  };

  const doneMessage = (sessions: number | null, entries: number | null): string => {
    if (sessions === null) return entries ? t.exportedBodyEntries(entries) : t.exportBodyNothing;
    if (entries === null) return sessions ? t.exportedSessions(sessions) : t.exportNothing;
    return sessions || entries ? t.exportedAll(sessions, entries) : t.exportAllNothing;
  };

  const formats: ExportFormat[] = body ? ["csv", "json", "bodyCsv"] : ["csv", "json"];
  const labels: Record<ExportFormat, string> = {
    csv: t.downloadCsv,
    json: t.downloadJson,
    bodyCsv: t.downloadBodyCsv,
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
        {body && <p className={accountStyles.body}>{t.exportBodyHint}</p>}
        <p className={accountStyles.body}>{t.exportExcelHint}</p>
      </section>
      <div className={styles.actions}>
        {formats.map((format) => (
          <button
            key={format}
            className={styles.download}
            disabled={reading}
            onClick={() => {
              void exportAs(format);
            }}
          >
            {labels[format]}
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
              ? state.format === "bodyCsv"
                ? t.exportingBody
                : t.exporting
              : doneMessage(state.sessions, state.entries)}
          </p>
        )
      )}
    </main>
  );
}
