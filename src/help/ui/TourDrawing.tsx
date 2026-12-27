import type { ReactNode } from "react";
import type { TourStep } from "../domain/welcomeTour";
import styles from "./WelcomeTour.module.css";

const ACCENT = "var(--accent)";
const LINE = "var(--line)";
const MUTED = "var(--muted)";
const SURFACE = "var(--surface)";

/** The app's stopwatch, as in its icon. */
const welcome = (
  <g fill="none" stroke={ACCENT} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="120" cy="58" r="30" strokeWidth="6" />
    <path d="M120 40v18l12 9" strokeWidth="6" />
    <path d="M112 14h16M120 16v10M143 31l5-5" strokeWidth="6" />
  </g>
);

/** A running timer: what is left of a phase, and its rounds. */
const timers = (
  <>
    <circle cx="84" cy="52" r="36" fill="none" stroke={LINE} strokeWidth="7" />
    <path
      d="M84 16a36 36 0 1 1-34.2 24.9"
      fill="none"
      stroke={ACCENT}
      strokeWidth="7"
      strokeLinecap="round"
    />
    <text x="84" y="61" textAnchor="middle" fill="var(--text)" fontSize="26" fontWeight="800">
      0:20
    </text>
    {[0, 1, 2, 3, 4, 5, 6, 7].map((round) => (
      <rect
        key={round}
        x={144 + (round % 4) * 16}
        y={round < 4 ? 36 : 56}
        width="10"
        height="12"
        rx="3"
        fill={round < 3 ? ACCENT : LINE}
      />
    ))}
  </>
);

/** A routine's table: a row per exercise, with its reps and its weight. */
const routines = (
  <>
    {[0, 1, 2].map((row) => (
      <g key={row} transform={`translate(48 ${10 + row * 29})`}>
        <rect width="144" height="25" rx="7" fill={SURFACE} />
        <rect x="9" y="8" width="9" height="9" rx="2.5" fill={ACCENT} />
        <rect x="26" y="9.5" width={[52, 40, 46][row]} height="6" rx="3" fill="var(--text)" />
        <rect x="92" y="9.5" width="16" height="6" rx="3" fill={MUTED} />
        <rect x="116" y="9.5" width="19" height="6" rx="3" fill={MUTED} />
      </g>
    ))}
  </>
);

/** Days trained in the calendar, and a weight that goes up in the progress chart. */
const history = (
  <>
    {Array.from({ length: 20 }, (_, day) => (
      <rect
        key={day}
        x={26 + (day % 5) * 15}
        y={18 + Math.floor(day / 5) * 18}
        width="11"
        height="12"
        rx="3"
        fill={[1, 3, 6, 8, 11, 13, 14, 16, 18].includes(day) ? ACCENT : LINE}
      />
    ))}
    <path d="M122 14v72h94" fill="none" stroke={LINE} strokeWidth="2" />
    <path
      d="M134 74l24-14 24-8 24-26"
      fill="none"
      stroke={ACCENT}
      strokeWidth="4"
      strokeLinejoin="round"
    />
    {[
      [134, 74],
      [158, 60],
      [182, 52],
      [206, 26],
    ].map(([x, y]) => (
      <circle key={x} cx={x} cy={y} r="5" fill={ACCENT} />
    ))}
  </>
);

const DRAWINGS: Record<TourStep["id"], ReactNode> = { welcome, timers, routines, history };

/** A step's drawing (welcome-tour D1), in the app's own style. It adds nothing to the text. */
export function TourDrawing({ step }: { step: TourStep["id"] }) {
  return (
    <svg className={styles.drawing} viewBox="0 0 240 104" aria-hidden="true">
      {DRAWINGS[step]}
    </svg>
  );
}
