import styles from "./LineChart.module.css";

/** One point of a line: its value and the moment it belongs to. */
export interface LinePoint {
  value: number;
  time: number;
}

interface LineChartProps {
  /** Oldest first, at least two: a lone point shows no change, so callers say it instead. */
  points: readonly LinePoint[];
  /** The text alternative, which says what the line shows (role="img"). */
  label: string;
  /** A value as written on the chart, with its unit, like "65 kg". */
  format: (value: number) => string;
  /** A point's moment as written under the first and last point, like "Dec 9". */
  day: (time: number) => string;
  /**
   * How points are spread across: evenly by order ("index", History's progress) or by their
   * real time ("time", the body log, S6).
   */
  spacing: "index" | "time";
}

const WIDTH = 320;
const HEIGHT = 156;
/** Where the plot starts, right of the highest and lowest value, unless they need more room. */
const LEFT = 64;
/** Between those values and the plot, with the value axis in it. */
const VALUE_GAP = 14;
/** The room a character of those values takes, at their font size, a little over the widest digit. */
const CHARACTER = 5.5;
const RIGHT = 12;
const TOP = 16;
/** Room under the plot for the time axis and its first and last day. */
const BOTTOM = 40;
/** Where the time axis runs, a little under the lowest dot. */
const BASELINE = HEIGHT - BOTTOM + 10;

/**
 * A hand-drawn line chart (D5): the axes, the first and last day, the highest and lowest value,
 * the line and a dot per point. Shared by History's progress and the body log.
 */
export function LineChart({ points, label, format, day, spacing }: LineChartProps) {
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const firstTime = points[0]?.time ?? 0;
  const lastTime = points.at(-1)?.time ?? 0;

  const longest = Math.max(format(max).length, format(min).length);
  const left = Math.max(LEFT, VALUE_GAP + longest * CHARACTER);

  const x = (index: number) => {
    const plot = WIDTH - left - RIGHT;
    if (spacing === "index") return left + (index * plot) / (points.length - 1);
    if (lastTime === firstTime) return left + plot / 2;
    return left + ((points[index]!.time - firstTime) * plot) / (lastTime - firstTime);
  };
  const y = (value: number) =>
    max === min
      ? (TOP + HEIGHT - BOTTOM) / 2
      : TOP + ((max - value) * (HEIGHT - TOP - BOTTOM)) / (max - min);
  const dots = values.map((value, index) => ({ cx: x(index), cy: y(value) }));

  return (
    <svg className={styles.chart} role="img" aria-label={label} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <line className={styles.axis} x1={left - 8} y1={TOP} x2={left - 8} y2={BASELINE} />
      <line className={styles.axis} x1={left - 8} y1={BASELINE} x2={WIDTH - RIGHT} y2={BASELINE} />
      <text className={styles.tick} x={left} y={HEIGHT - 8} textAnchor="start">
        {day(firstTime)}
      </text>
      <text className={styles.tick} x={WIDTH - RIGHT} y={HEIGHT - 8} textAnchor="end">
        {day(lastTime)}
      </text>
      <text
        className={styles.tick}
        x={left - VALUE_GAP}
        y={y(max)}
        textAnchor="end"
        dominantBaseline="middle"
      >
        {format(max)}
      </text>
      {max !== min && (
        <text
          className={styles.tick}
          x={left - VALUE_GAP}
          y={y(min)}
          textAnchor="end"
          dominantBaseline="middle"
        >
          {format(min)}
        </text>
      )}
      <polyline
        className={styles.line}
        points={dots.map(({ cx, cy }) => `${cx},${cy}`).join(" ")}
      />
      {dots.map(({ cx, cy }, index) => (
        <circle
          key={`${points[index]!.time}-${index}`}
          className={styles.dot}
          cx={cx}
          cy={cy}
          r={5}
        />
      ))}
    </svg>
  );
}
