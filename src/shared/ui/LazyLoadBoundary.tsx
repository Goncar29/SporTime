import {
  Component,
  lazy,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "./LazyLoadBoundary.module.css";

/** The code of a screen loaded only when opened did not load, told apart from errors in it. */
class LazyLoadError extends Error {
  constructor(cause: unknown) {
    super("A screen's code did not load", { cause });
  }
}

export interface RetryableLazy<P extends object> {
  /** The same component until `retry`, so React can wait for its load. */
  current: () => LazyExoticComponent<ComponentType<P>>;
  /** Forgets a failed load, which React keeps, so the next `current` loads again. */
  retry: () => void;
}

/** A component loaded the first time it is shown, that can load again after failing. */
export function retryableLazy<P extends object>(
  load: () => Promise<ComponentType<P>>,
): RetryableLazy<P> {
  const make = () =>
    lazy(() =>
      load().then(
        (component) => ({ default: component }),
        (cause: unknown) => {
          throw new LazyLoadError(cause);
        },
      ),
    );
  let component = make();
  return {
    current: () => component,
    retry: () => {
      component = make();
    },
  };
}

interface LazyLoadBoundaryProps {
  /** Called before showing the screen again; it should `retry` the lazy components shown. */
  onRetry: () => void;
  onBack: () => void;
  /** Called on every render, so a retried lazy component is read again. */
  children: () => ReactNode;
}

/**
 * Shows a screen loaded only when opened, or, when its code does not load (offline, or replaced
 * by a newer version of the app), says so with Try again and Back instead of breaking the app.
 * Any other error goes on to whatever handles it above.
 */
export class LazyLoadBoundary extends Component<LazyLoadBoundaryProps, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  override componentDidCatch(error: unknown) {
    if (error instanceof LazyLoadError) {
      console.error("Loading a screen failed:", error.cause);
    }
  }

  override render() {
    const { error } = this.state;
    if (error === null) return this.props.children();
    if (!(error instanceof LazyLoadError)) throw error;
    return (
      <LoadFailure
        onRetry={() => {
          this.props.onRetry();
          this.setState({ error: null });
        }}
        onBack={this.props.onBack}
      />
    );
  }
}

function LoadFailure({ onRetry, onBack }: { onRetry: () => void; onBack: () => void }) {
  const { t } = useI18n();
  return (
    <main className={styles.page}>
      <p className={styles.error} role="alert">
        {t.screenLoadFailed}
      </p>
      <div className={styles.actions}>
        <button className={styles.retry} onClick={onRetry}>
          {t.tryAgain}
        </button>
        <button className={styles.back} onClick={onBack}>
          {t.back}
        </button>
      </div>
    </main>
  );
}
