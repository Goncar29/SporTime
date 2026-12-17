import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { BodyLog } from "../../body/application/ports";
import type { BodyEntry } from "../../body/domain/bodyEntry";
import { MESSAGES } from "../../i18n/messages";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryLog } from "../application/ports";
import { buildHistoryCsv, buildHistoryJson, type ExportLabels } from "../domain/export";
import type { HistoryEntry } from "../domain/historyEntry";
import { ExportScreen } from "./ExportScreen";

const entries: HistoryEntry[] = [
  {
    id: "t1",
    config: defaultConfig("tabata"),
    finishedAt: new Date(2026, 11, 2, 18).getTime(),
    activeMs: 240_000,
    marks: 0,
  },
  {
    id: "r1",
    routine: "Día A",
    exercises: [{ name: "Remo", sets: [{ reps: 10, weight: 62.5, weightUnit: "kg" }] }],
    finishedAt: new Date(2026, 11, 3, 18).getTime(),
    activeMs: 1_830_000,
  },
];

/** Thursday 2026-12-10, local time. */
const NOW = new Date(2026, 11, 10, 12).getTime();

/** The CSV words of each language (S6, D2), spelled out so a changed translation shows here. */
const LABELS: Record<"en" | "es", ExportLabels> = {
  en: {
    columns: {
      date: "Date",
      type: "Type",
      name: "Name",
      exercise: "Exercise",
      set: "Set",
      reps: "Reps",
      weight: "Weight",
      unit: "Unit",
      duration: "Duration (s)",
    },
    routine: "Routine",
    timer: "Timer",
    mode: (mode) => MESSAGES.en.modes[mode].label,
  },
  es: {
    columns: {
      date: "Fecha",
      type: "Tipo",
      name: "Nombre",
      exercise: "Ejercicio",
      set: "Serie",
      reps: "Repeticiones",
      weight: "Peso",
      unit: "Unidad",
      duration: "Duración (s)",
    },
    routine: "Rutina",
    timer: "Timer",
    mode: (mode) => MESSAGES.es.modes[mode].label,
  },
};

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function renderIn(
  language: "en" | "es",
  listAll: HistoryLog["listAll"] = () => Promise.resolve(entries),
) {
  const readAll = vi.fn(listAll);
  const log: HistoryLog = {
    subscribe: () => () => undefined,
    add: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    update: () => Promise.resolve(),
    countFinishedBetween: () => Promise.resolve(0),
    listAll: readAll,
  };
  const download = vi.fn();
  const onBack = vi.fn();
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <ExportScreen log={log} download={download} now={() => NOW} onBack={onBack} />
    </I18nProvider>,
  );
  return { readAll, download, onBack };
}

const button = (name: string) => screen.getByRole("button", { name });
const settle = () => act(() => Promise.resolve());

describe("ExportScreen", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("titles the page, explains it and offers both formats (S1, D7)", () => {
    renderIn("es");
    expect(screen.getByRole("heading", { level: 1, name: "Exportar mis datos" })).toBeVisible();
    expect(screen.getByText(/todas tus sesiones/i)).toBeInTheDocument();
    expect(button("Descargar CSV")).toBeEnabled();
    expect(button("Descargar JSON")).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says how to open the CSV in Excel, in each language (D1)", () => {
    renderIn("es");
    expect(screen.getByText("En Excel: Datos → Desde texto/CSV.")).toBeVisible();
    cleanup();
    renderIn("en");
    expect(screen.getByText("In Excel: Data → From Text/CSV.")).toBeVisible();
  });

  it("downloads every session as CSV in Spanish, read from the server (S1, S4, S6, D1, D4, D6)", async () => {
    const { readAll, download } = renderIn("es");
    fireEvent.click(button("Descargar CSV"));
    await settle();
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(
      "sportime-2026-12-10.csv",
      buildHistoryCsv(entries, "es", LABELS.es),
      "text/csv;charset=utf-8",
    );
    expect(download.mock.calls[0]![1]).toContain(
      "Fecha,Tipo,Nombre,Ejercicio,Serie,Repeticiones,Peso,Unidad,Duración (s)\r\n",
    );
    expect(download.mock.calls[0]![1]).toContain(",Timer,Tabata,");
  });

  it("downloads the CSV with English headers and words in English (S6)", async () => {
    const { download } = renderIn("en");
    fireEvent.click(button("Download CSV"));
    await settle();
    expect(download).toHaveBeenCalledWith(
      "sportime-2026-12-10.csv",
      buildHistoryCsv(entries, "en", LABELS.en),
      "text/csv;charset=utf-8",
    );
    expect(download.mock.calls[0]![1]).toContain(
      "Date,Type,Name,Exercise,Set,Reps,Weight,Unit,Duration (s)\r\n",
    );
  });

  it("downloads every session as JSON (S1, D3, D4)", async () => {
    const { readAll, download } = renderIn("en");
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(
      "sportime-2026-12-10.json",
      buildHistoryJson(entries, NOW),
      "application/json",
    );
  });

  it("says it is reading and disables both buttons until the read ends (D7)", async () => {
    const read = deferred<HistoryEntry[]>();
    const { download } = renderIn("es", () => read.promise);
    fireEvent.click(button("Descargar CSV"));
    expect(screen.getByRole("status")).toHaveTextContent("Leyendo tu historial…");
    expect(button("Descargar CSV")).toBeDisabled();
    expect(button("Descargar JSON")).toBeDisabled();
    expect(download).not.toHaveBeenCalled();

    read.resolve(entries);
    await settle();
    expect(button("Descargar CSV")).toBeEnabled();
    expect(button("Descargar JSON")).toBeEnabled();
  });

  it("says how many sessions were exported, in the singular too (D7)", async () => {
    renderIn("es");
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("Se exportaron 2 sesiones.");
    cleanup();

    renderIn("en", () => Promise.resolve([entries[0]!]));
    fireEvent.click(button("Download CSV"));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("Exported 1 session.");
    expect(MESSAGES.es.exportedSessions(1)).toBe("Se exportó 1 sesión.");
    expect(MESSAGES.en.exportedSessions(3)).toBe("Exported 3 sessions.");
  });

  it("says there is nothing to export and downloads nothing without sessions (D7)", async () => {
    const { download } = renderIn("es", () => Promise.resolve([]));
    fireEvent.click(button("Descargar CSV"));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("No hay sesiones para exportar.");
    expect(download).not.toHaveBeenCalled();
    expect(button("Descargar CSV")).toBeEnabled();
  });

  it("shows an alert and downloads nothing when the server cannot be reached (S4, D7)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    const { download } = renderIn("es", () => Promise.reject(offline));
    fireEvent.click(button("Descargar CSV"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(MESSAGES.es.failureOffline);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
    expect(button("Descargar CSV")).toBeEnabled();
    expect(button("Descargar JSON")).toBeEnabled();
  });

  it("shows its own alert for a failure nothing specific explains (D7)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { download } = renderIn("en", () => Promise.reject(new Error("boom")));
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't read your history to export it. Try again.",
    );
    expect(download).not.toHaveBeenCalled();
  });

  it("downloads nothing when the page is left while reading (D7)", async () => {
    const read = deferred<HistoryEntry[]>();
    const { download, onBack } = renderIn("es", () => read.promise);
    fireEvent.click(button("Descargar CSV"));
    fireEvent.click(button("Volver"));
    expect(onBack).toHaveBeenCalledTimes(1);
    cleanup();

    read.resolve(entries);
    await settle();
    expect(download).not.toHaveBeenCalled();
  });

  it("still logs a read that fails after the page is left, without showing it (D7)", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const read = deferred<HistoryEntry[]>();
    const { download } = renderIn("es", () => read.promise);
    fireEvent.click(button("Descargar JSON"));
    cleanup();

    read.reject(new Error("boom"));
    await settle();
    expect(download).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalled();
  });

  it("reads the sessions once for both formats on the same visit (S4, D7)", async () => {
    const { readAll, download } = renderIn("es");
    fireEvent.click(button("Descargar CSV"));
    await settle();
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(download.mock.calls).toEqual([
      [
        "sportime-2026-12-10.csv",
        buildHistoryCsv(entries, "es", LABELS.es),
        "text/csv;charset=utf-8",
      ],
      ["sportime-2026-12-10.json", buildHistoryJson(entries, NOW), "application/json"],
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("Se exportaron 2 sesiones.");
    expect(button("Descargar CSV")).toBeEnabled();
  });

  it("reads again after a failed read (D7)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    let calls = 0;
    const { readAll, download } = renderIn("es", () =>
      ++calls === 1 ? Promise.reject(offline) : Promise.resolve(entries),
    );
    fireEvent.click(button("Descargar CSV"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(MESSAGES.es.failureOffline);
    expect(download).not.toHaveBeenCalled();

    fireEvent.click(button("Descargar CSV"));
    await settle();
    expect(readAll).toHaveBeenCalledTimes(2);
    expect(download).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Se exportaron 2 sesiones.");
  });

  it("reads again when the page is opened again (S4)", async () => {
    const listAll = vi.fn(() => Promise.resolve(entries));
    renderIn("es", listAll);
    fireEvent.click(button("Descargar CSV"));
    await settle();
    cleanup();

    const { download } = renderIn("es", listAll);
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(listAll).toHaveBeenCalledTimes(2);
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-2026-12-10.json",
      buildHistoryJson(entries, NOW),
      "application/json",
    );
  });

  it("reads the new history when the page is handed another one (D7)", async () => {
    const secondRead = vi.fn(() => Promise.resolve(entries.slice(1)));
    const logOf = (listAll: HistoryLog["listAll"]): HistoryLog => ({
      subscribe: () => () => undefined,
      add: () => Promise.resolve(),
      remove: () => Promise.resolve(),
      update: () => Promise.resolve(),
      countFinishedBetween: () => Promise.resolve(0),
      listAll,
    });
    const first = logOf(() => Promise.resolve(entries));
    const second = logOf(secondRead);
    const download = vi.fn();
    const store = { get: () => "es" as const, set: () => undefined };
    const page = (log: HistoryLog) => (
      <I18nProvider store={store} browserLanguages={["es"]}>
        <ExportScreen log={log} download={download} now={() => NOW} onBack={() => undefined} />
      </I18nProvider>
    );
    const { rerender } = render(page(first));
    fireEvent.click(button("Descargar CSV"));
    await settle();

    rerender(page(second));
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(secondRead).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenLastCalledWith(
      "sportime-2026-12-10.json",
      buildHistoryJson(entries.slice(1), NOW),
      "application/json",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Se exportó 1 sesión.");
  });

  it("never serves a read from the previous history after it changes mid-read (D7)", async () => {
    const pending = deferred<HistoryEntry[]>();
    const secondRead = vi.fn(() => Promise.resolve(entries.slice(1)));
    const logOf = (listAll: HistoryLog["listAll"]): HistoryLog => ({
      subscribe: () => () => undefined,
      add: () => Promise.resolve(),
      remove: () => Promise.resolve(),
      update: () => Promise.resolve(),
      countFinishedBetween: () => Promise.resolve(0),
      listAll,
    });
    const second = logOf(secondRead);
    const download = vi.fn();
    const store = { get: () => "es" as const, set: () => undefined };
    const page = (log: HistoryLog) => (
      <I18nProvider store={store} browserLanguages={["es"]}>
        <ExportScreen log={log} download={download} now={() => NOW} onBack={() => undefined} />
      </I18nProvider>
    );
    const { rerender } = render(page(logOf(() => pending.promise)));
    fireEvent.click(button("Descargar CSV"));
    rerender(page(second));
    pending.resolve(entries);
    await settle();
    expect(download).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(button("Descargar JSON")).toBeEnabled();

    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(secondRead).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-2026-12-10.json",
      buildHistoryJson(entries.slice(1), NOW),
      "application/json",
    );
  });

  it("goes back with the Back button", () => {
    const { onBack } = renderIn("en");
    fireEvent.click(button("Back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

/** Given oldest first, so the newest-first order is the export's own doing. */
const bodyEntries: BodyEntry[] = [
  { date: "2026-12-01", waistMm: 813 },
  { date: "2026-12-09", weightG: 80_500, waistMm: 820 },
];

interface BodyOptions {
  history?: HistoryLog["listAll"];
  body?: BodyLog["listAll"];
  units?: string | null;
}

function renderWithBody(
  language: "en" | "es",
  {
    history = () => Promise.resolve(entries),
    body = () => Promise.resolve(bodyEntries),
    units = null,
  }: BodyOptions = {},
) {
  const readAll = vi.fn(history);
  const readBody = vi.fn(body);
  const log: HistoryLog = {
    subscribe: () => () => undefined,
    add: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    update: () => Promise.resolve(),
    countFinishedBetween: () => Promise.resolve(0),
    listAll: readAll,
  };
  const bodyLog = { listAll: readBody };
  const download = vi.fn();
  const store = { get: () => language, set: () => undefined };
  const page = (current: Pick<BodyLog, "listAll">) => (
    <I18nProvider store={store} browserLanguages={[language]}>
      <ExportScreen
        log={log}
        body={current}
        bodyUnits={{ get: () => units }}
        download={download}
        now={() => NOW}
        onBack={() => undefined}
      />
    </I18nProvider>
  );
  const { rerender } = render(page(bodyLog));
  return { readAll, readBody, download, rerender: (next: typeof bodyLog) => rerender(page(next)) };
}

describe("ExportScreen with a body log (body log T4, S9, D7)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("offers the measurements CSV only with a body log, and says the JSON includes them", () => {
    renderWithBody("es");
    expect(button("Descargar medidas (CSV)")).toBeEnabled();
    expect(button("Descargar CSV")).toBeEnabled();
    expect(button("Descargar JSON")).toBeEnabled();
    expect(
      screen.getByText(
        "El JSON incluye también tu peso y tus medidas, que puedes descargar aparte en su propio CSV.",
      ),
    ).toBeVisible();
    cleanup();

    renderIn("en");
    expect(screen.queryByRole("button", { name: "Download measurements (CSV)" })).toBeNull();
    expect(screen.queryByText(/also includes your body weight/)).toBeNull();
    expect(screen.getAllByRole("button").map((each) => each.textContent)).toEqual([
      "Back",
      "Download CSV",
      "Download JSON",
    ]);
  });

  it("downloads the measurements as CSV in Spanish, kg and cm, newest day first, reading no sessions", async () => {
    const { readAll, readBody, download } = renderWithBody("es");
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(readBody).toHaveBeenCalledTimes(1);
    expect(readAll).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-cuerpo-2026-12-10.csv",
      "\uFEFF" +
        "Fecha,Peso (kg),Cintura (cm),Pecho (cm),Cadera (cm),Brazo (cm),Muslo (cm)\r\n" +
        '2026-12-09,"80,5","82,0",,,,\r\n' +
        '2026-12-01,,"81,3",,,,\r\n',
      "text/csv;charset=utf-8",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Se exportaron 2 registros de medidas.");
  });

  it("downloads the measurements in English in lb and in when that is the preference", async () => {
    const { download } = renderWithBody("en", {
      body: () => Promise.resolve(bodyEntries.slice(1)),
      units: "imperial",
    });
    fireEvent.click(button("Download measurements (CSV)"));
    await settle();
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-body-2026-12-10.csv",
      "\uFEFF" +
        "Date,Weight (lb),Waist (in),Chest (in),Hips (in),Arm (in),Thigh (in)\r\n" +
        "2026-12-09,177.5,32.3,,,,\r\n",
      "text/csv;charset=utf-8",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Exported 1 measurement entry.");
    expect(MESSAGES.es.exportedBodyEntries(1)).toBe("Se exportó 1 registro de medidas.");
    expect(MESSAGES.en.exportedBodyEntries(3)).toBe("Exported 3 measurement entries.");
  });

  it("says there are no measurements and downloads nothing without entries", async () => {
    const { download } = renderWithBody("es", { body: () => Promise.resolve([]) });
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("No hay medidas para exportar.");
    expect(download).not.toHaveBeenCalled();
    expect(button("Descargar medidas (CSV)")).toBeEnabled();
  });

  it("says it is reading the measurements and disables the three buttons meanwhile", async () => {
    const read = deferred<BodyEntry[]>();
    renderWithBody("es", { body: () => read.promise });
    fireEvent.click(button("Descargar medidas (CSV)"));
    expect(screen.getByRole("status")).toHaveTextContent("Leyendo tus medidas…");
    for (const name of ["Descargar CSV", "Descargar JSON", "Descargar medidas (CSV)"]) {
      expect(button(name)).toBeDisabled();
    }
    read.resolve(bodyEntries);
    await settle();
    expect(button("Descargar medidas (CSV)")).toBeEnabled();
  });

  it("shows an alert and downloads nothing when the measurements cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    const { download } = renderWithBody("es", { body: () => Promise.reject(offline) });
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(MESSAGES.es.failureOffline);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
    cleanup();

    const failed = renderWithBody("en", { body: () => Promise.reject(new Error("boom")) });
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't read your measurements to export them. Try again.",
    );
    expect(failed.download).not.toHaveBeenCalled();
  });

  // T4b, R2-export-error-attribution-by-mutation: each read answers for its own failure.
  it("reports a failed sessions read as the history's and a failed body read as the body log's", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sessions = renderWithBody("en", { history: () => Promise.reject(new Error("boom")) });
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't read your history to export it. Try again.",
    );
    expect(failed).toHaveBeenCalledExactlyOnceWith("Exporting the history failed:", "no code");
    expect(sessions.readBody).not.toHaveBeenCalled();
    expect(sessions.download).not.toHaveBeenCalled();
    cleanup();
    failed.mockClear();

    const body = renderWithBody("en", {
      body: () => Promise.reject(Object.assign(new Error("boom"), { code: "internal" })),
    });
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't read your measurements to export them. Try again.",
    );
    expect(failed).toHaveBeenCalledExactlyOnceWith("Exporting the body log failed:", "internal");
    expect(body.readAll).toHaveBeenCalledTimes(1);
    expect(body.download).not.toHaveBeenCalled();
    failed.mockClear();

    // The sessions read on this visit is kept, so the measurements CSV fails as the body log too.
    fireEvent.click(button("Download measurements (CSV)"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't read your measurements to export them. Try again.",
    );
    expect(failed).toHaveBeenCalledExactlyOnceWith("Exporting the body log failed:", "internal");
    expect(body.download).not.toHaveBeenCalled();
  });

  it("puts the measurements in the JSON and counts both", async () => {
    const { download } = renderWithBody("es");
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-2026-12-10.json",
      buildHistoryJson(entries, NOW, bodyEntries),
      "application/json",
    );
    const parsed = JSON.parse(download.mock.calls[0]![1] as string) as { body: object[] };
    expect(parsed.body).toEqual([
      { date: "2026-12-09", weightG: 80_500, weightKg: 80.5, waistMm: 820, waistCm: 82 },
      { date: "2026-12-01", waistMm: 813, waistCm: 81.3 },
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Se exportaron 2 sesiones y 2 registros de medidas.",
    );
    expect(MESSAGES.en.exportedAll(1, 1)).toBe("Exported 1 session and 1 measurement entry.");
  });

  it("downloads the JSON with measurements and no sessions, and nothing when both are empty", async () => {
    const { download } = renderWithBody("en", { history: () => Promise.resolve([]) });
    fireEvent.click(button("Download JSON"));
    await settle();
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-2026-12-10.json",
      buildHistoryJson([], NOW, bodyEntries),
      "application/json",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Exported 0 sessions and 2 measurement entries.",
    );
    cleanup();

    const empty = renderWithBody("es", {
      history: () => Promise.resolve([]),
      body: () => Promise.resolve([]),
    });
    fireEvent.click(button("Descargar JSON"));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent(
      "No hay sesiones ni medidas para exportar.",
    );
    expect(empty.download).not.toHaveBeenCalled();
  });

  it("reads each log once per visit, whichever buttons are used", async () => {
    const { readAll, readBody, download } = renderWithBody("es");
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    fireEvent.click(button("Descargar JSON"));
    await settle();
    fireEvent.click(button("Descargar CSV"));
    await settle();
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(readBody).toHaveBeenCalledTimes(1);
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(download.mock.calls.map((call) => call[0])).toEqual([
      "sportime-cuerpo-2026-12-10.csv",
      "sportime-2026-12-10.json",
      "sportime-2026-12-10.csv",
      "sportime-cuerpo-2026-12-10.csv",
    ]);
  });

  it("reads the measurements again after a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let calls = 0;
    const { readBody, download } = renderWithBody("es", {
      body: () =>
        ++calls === 1 ? Promise.reject(new Error("boom")) : Promise.resolve(bodyEntries),
    });
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos leer tus medidas para exportarlas. Inténtalo de nuevo.",
    );
    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(readBody).toHaveBeenCalledTimes(2);
    expect(download).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reads the new body log when the page is handed another one, never serving the old read", async () => {
    const pending = deferred<BodyEntry[]>();
    const { download, rerender } = renderWithBody("es", { body: () => pending.promise });
    fireEvent.click(button("Descargar medidas (CSV)"));
    const secondRead = vi.fn(() => Promise.resolve(bodyEntries.slice(0, 1)));
    rerender({ listAll: secondRead });
    pending.resolve(bodyEntries);
    await settle();
    expect(download).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(button("Descargar medidas (CSV)"));
    await settle();
    expect(secondRead).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledExactlyOnceWith(
      "sportime-cuerpo-2026-12-10.csv",
      expect.stringContaining('\r\n2026-12-01,,"81,3",,,,\r\n'),
      "text/csv;charset=utf-8",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Se exportó 1 registro de medidas.");
  });

  it("downloads nothing when the page is left while reading the measurements", async () => {
    const read = deferred<BodyEntry[]>();
    const { download } = renderWithBody("es", { body: () => read.promise });
    fireEvent.click(button("Descargar medidas (CSV)"));
    cleanup();
    read.resolve(bodyEntries);
    await settle();
    expect(download).not.toHaveBeenCalled();
  });
});
