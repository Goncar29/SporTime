import { useI18n } from "../../i18n/ui/I18nProvider";
import type { WeightUnit } from "../../routines/domain/routine";
import { STANDARD_PLATES, type Load, type PlateResult } from "../domain/plates";
import styles from "./PlateCalculator.module.css";
import { plateNumberFormat } from "./plateFormat";

export interface PlateLoadResultProps {
  result: PlateResult;
  unit: WeightUnit;
  /** Offers "Use" on every load, called with its total (T3); none is offered without it. */
  onUse?: (total: number) => void;
}

/** What to put on each side of the bar for a target, with a drawing of the loaded bar (D5). */
export function PlateLoadResult({ result, unit, onUse }: PlateLoadResultProps) {
  const { t, language } = useI18n();
  const format = plateNumberFormat(language);
  const loadView = (load: Load, heading?: string) => (
    <LoadView load={load} unit={unit} heading={heading} onUse={onUse} />
  );

  switch (result.kind) {
    case "invalid":
      return null;
    case "exact":
      return <div className={styles.result}>{loadView(result.load)}</div>;
    case "belowBar":
      return (
        <div className={styles.result}>
          <p className={styles.message}>
            {t.plateBelowBar(format.weight(result.above.total, unit))}
          </p>
          {loadView(result.above)}
        </div>
      );
    case "notExact":
      return (
        <div className={styles.result}>
          <p className={styles.message}>{t.plateNotExact}</p>
          {result.below &&
            loadView(result.below, t.nearestBelow(format.weight(result.below.total, unit)))}
          {result.above &&
            loadView(result.above, t.nearestAbove(format.weight(result.above.total, unit)))}
        </div>
      );
  }
}

function LoadView({
  load,
  unit,
  heading,
  onUse,
}: {
  load: Load;
  unit: WeightUnit;
  heading?: string;
  onUse?: (total: number) => void;
}) {
  const { t, language } = useI18n();
  const format = plateNumberFormat(language);
  const total = format.weight(load.total, unit);
  const plates = format.plates(load.perSide);
  const empty = load.perSide.length === 0;
  return (
    <div className={styles.load}>
      {heading !== undefined && <p className={styles.loadHeading}>{heading}</p>}
      <p className={styles.perSide}>{empty ? t.perSideNone : t.perSide(plates)}</p>
      <BarDrawing
        perSide={load.perSide}
        unit={unit}
        label={empty ? t.plateDrawingBarOnly(total) : t.plateDrawing(total, plates)}
      />
      {onUse && (
        <button
          type="button"
          className={styles.use}
          onClick={() => {
            onUse(load.total);
          }}
        >
          {t.applyLoad(total)}
        </button>
      )}
    </div>
  );
}

const WIDTH = 320;
const HEIGHT = 100;
const CENTER = WIDTH / 2;
/** Half the grip between the sleeves, where no plate goes. */
const GRIP = 50;
/** The room for plates on each sleeve. */
const SLEEVE = CENTER - GRIP - 4;
/** The widest a plate is drawn, with the gap after it. */
const STEP = 16;
/** The share of its step a plate fills; the rest is the gap to the next plate. */
const PLATE_FILL = 0.85;
/** The empty room above and below the tallest plate. */
const PLATE_MARGIN = 2;
/** The tallest plate (the heaviest standard one), derived from HEIGHT so it always fits the drawing. */
const PLATE_MAX_HEIGHT = HEIGHT - 2 * PLATE_MARGIN;
/** The lightest plate is never drawn shorter than this, so it stays visible. */
const PLATE_MIN_HEIGHT = 24;

/** The bar seen from the front: the same plates on both sleeves, heaviest inside, taller when heavier. */
function BarDrawing({
  perSide,
  unit,
  label,
}: {
  perSide: readonly number[];
  unit: WeightUnit;
  label: string;
}) {
  const heaviest = STANDARD_PLATES[unit][0] ?? 1;
  const count = perSide.length;
  // Many small plates share the sleeve, thinner, so they never run past the bar's ends.
  const step = count === 0 ? 0 : Math.min(STEP, SLEEVE / count);
  const plateWidth = step * PLATE_FILL;
  const heightOf = (plate: number) =>
    PLATE_MIN_HEIGHT + (PLATE_MAX_HEIGHT - PLATE_MIN_HEIGHT) * Math.min(1, plate / heaviest);
  const rect = (plate: number, x: number, key: string) => {
    const height = heightOf(plate);
    return (
      <rect
        key={key}
        data-plate={plate}
        className={styles.plate}
        x={x}
        y={(HEIGHT - height) / 2}
        width={plateWidth}
        height={height}
        rx={2}
      />
    );
  };
  return (
    <svg
      className={styles.drawing}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    >
      <rect className={styles.bar} x={4} y={HEIGHT / 2 - 4} width={WIDTH - 8} height={8} rx={4} />
      {perSide.map((plate, index) =>
        rect(plate, CENTER - GRIP - (index + 1) * step, `left-${index}`),
      )}
      {perSide.map((plate, index) =>
        rect(plate, CENTER + GRIP + index * step + (step - plateWidth), `right-${index}`),
      )}
    </svg>
  );
}
