import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense, useState, type ComponentType } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { LazyLoadBoundary, retryableLazy } from "./LazyLoadBoundary";

function Loaded({ word }: { word: string }) {
  return <h1>{word}</h1>;
}

const offline = () => Promise.reject(new Error("Failed to fetch dynamically imported module"));
const online = () => Promise.resolve<ComponentType<{ word: string }>>(Loaded);

/** A screen loaded lazily inside the boundary, next to a button that stands for the tab bar. */
function Page({
  load,
  onBack,
}: {
  load: () => Promise<ComponentType<{ word: string }>>;
  onBack: () => void;
}) {
  const [screenLazy] = useState(() => retryableLazy(load));
  const [presses, setPresses] = useState(0);
  return (
    <>
      <LazyLoadBoundary onRetry={screenLazy.retry} onBack={onBack}>
        {() => {
          const Screen = screenLazy.current();
          return (
            <Suspense fallback={<p>Loading…</p>}>
              <Screen word="Shown" />
            </Suspense>
          );
        }}
      </LazyLoadBoundary>
      <button
        onClick={() => {
          setPresses((count) => count + 1);
        }}
      >
        Timer {presses}
      </button>
    </>
  );
}

const renderIn = (language: "en-US" | "es-AR", ui: React.ReactNode) =>
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
      {ui}
    </I18nProvider>,
  );

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  vi.restoreAllMocks();
});

it("shows the screen once it loads", async () => {
  renderIn("en-US", <Page load={online} onBack={vi.fn()} />);
  expect(await screen.findByRole("heading", { name: "Shown" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("says the screen could not open when its code fails to load, and the rest still works", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderIn("en-US", <Page load={offline} onBack={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't open this screen. Check your connection and try again.",
  );
  expect(screen.queryByRole("heading", { name: "Shown" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Timer 0" }));
  expect(screen.getByRole("button", { name: "Timer 1" })).toBeInTheDocument();
});

it("goes back from the failure", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const onBack = vi.fn();
  renderIn("en-US", <Page load={offline} onBack={onBack} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

it("loads again on Try again, and shows the screen when it loads the second time", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi
    .fn<() => Promise<ComponentType<{ word: string }>>>()
    .mockImplementationOnce(offline)
    .mockImplementation(online);
  renderIn("en-US", <Page load={load} onBack={vi.fn()} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Shown" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

it("still says so when Try again fails too", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi.fn(offline);
  renderIn("en-US", <Page load={load} onBack={vi.fn()} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await settle();
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

it("speaks Spanish", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderIn("es-AR", <Page load={offline} onBack={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo abrir esta pantalla. Revisa tu conexión e inténtalo de nuevo.",
  );
  expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
});

it("lets errors other than a failed load go on to whatever handles them", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  function Broken(): never {
    throw new Error("a bug");
  }
  expect(() =>
    renderIn(
      "en-US",
      <LazyLoadBoundary onRetry={vi.fn()} onBack={vi.fn()}>
        {() => <Broken />}
      </LazyLoadBoundary>,
    ),
  ).toThrow("a bug");
  await settle();
});
