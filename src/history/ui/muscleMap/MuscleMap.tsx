import { useId, type KeyboardEvent } from "react";
import { BODY_VIEW_BOX, bodyBack, bodyFront, type BodyPart } from "./bodyPaths";
import styles from "./MuscleMap.module.css";
import { intensityStep, SLUG_GROUP, type MuscleGroupId } from "./types";

export interface MuscleMapProps {
  /** How much each group was worked, 0 to 1; absent or 0 is not worked (D3). */
  levels: Partial<Record<MuscleGroupId, number>>;
  /** The group outlined, if any. */
  selected?: MuscleGroupId | undefined;
  /** Makes the groups buttons that report the one activated (D5). */
  onSelect?: ((group: MuscleGroupId) => void) | undefined;
  /** Each group's localized name. */
  labels: Readonly<Record<MuscleGroupId, string>>;
  frontLabel: string;
  backLabel: string;
  /**
   * "presentation" where the drawings must not count as images, beside a chart that is one: their
   * groups are still buttons.
   */
  drawingRole?: "presentation" | undefined;
}

/** The neutral body, then the reds from the lightest to the strongest (D3). */
const STEP_CLASS = [styles.step0, styles.step1, styles.step2, styles.step3, styles.step4];

/** The paths of a region: the figure's left, its right, and those shared by both. */
function drawn(part: BodyPart) {
  return [
    ...part.left.map((d, index) => <path key={`left-${index}`} data-side="left" d={d} />),
    ...part.right.map((d, index) => <path key={`right-${index}`} data-side="right" d={d} />),
    ...part.common.map((d, index) => <path key={`common-${index}`} data-side="common" d={d} />),
  ];
}

interface ViewProps extends Omit<MuscleMapProps, "frontLabel" | "backLabel"> {
  parts: readonly BodyPart[];
  viewBox: string;
  label: string;
}

function View({
  parts,
  viewBox,
  label,
  levels,
  selected,
  onSelect,
  labels,
  drawingRole,
}: ViewProps) {
  const captionId = useId();
  const outlined =
    selected === undefined ? [] : parts.filter((part) => SLUG_GROUP[part.slug] === selected);

  return (
    <figure className={styles.view} aria-labelledby={captionId}>
      <svg
        className={styles.body}
        viewBox={viewBox}
        role={drawingRole}
        // Without buttons the drawing says nothing the caption and the text list do not.
        aria-hidden={onSelect === undefined ? true : undefined}
        focusable="false"
      >
        {parts.map((part) => {
          const group = SLUG_GROUP[part.slug];
          if (group === null) {
            return (
              <g key={part.slug} data-slug={part.slug} className={styles.neutral}>
                {drawn(part)}
              </g>
            );
          }
          const step = intensityStep(levels[group]);
          const className = `${styles.group} ${STEP_CLASS[step]}`;
          if (onSelect === undefined) {
            return (
              <g
                key={part.slug}
                data-slug={part.slug}
                data-group={group}
                data-intensity={step}
                className={className}
              >
                {drawn(part)}
              </g>
            );
          }
          return (
            <g
              key={part.slug}
              data-slug={part.slug}
              data-group={group}
              data-intensity={step}
              className={`${className} ${styles.interactive}`}
              role="button"
              tabIndex={0}
              aria-label={labels[group]}
              aria-pressed={selected === group}
              onClick={() => {
                onSelect(group);
              }}
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                // Space would also scroll the page.
                event.preventDefault();
                onSelect(group);
              }}
            >
              {drawn(part)}
            </g>
          );
        })}
        {/* Drawn last, over its neighbors, so the whole outline shows. */}
        {outlined.length > 0 && (
          <g className={styles.outline} data-outline={selected} aria-hidden="true">
            {outlined.flatMap((part) => drawn(part))}
          </g>
        )}
      </svg>
      <figcaption id={captionId} className={styles.caption}>
        {label}
      </figcaption>
    </figure>
  );
}

/** The scale's reds, from the lightest to the strongest, for a legend; decorative (D3). */
export function MuscleScale() {
  return (
    <span className={styles.scale} aria-hidden="true">
      {STEP_CLASS.slice(1).map((step, index) => (
        <span key={index} className={`${styles.swatch} ${step}`} data-step={index + 1} />
      ))}
    </span>
  );
}

/**
 * The body from the front and the back, side by side, each muscle group colored by how much it
 * was worked (T1; S1, S2, D1-D3).
 */
export function MuscleMap({ frontLabel, backLabel, ...props }: MuscleMapProps) {
  return (
    <div className={styles.map}>
      <View {...props} parts={bodyFront} viewBox={BODY_VIEW_BOX.front} label={frontLabel} />
      <View {...props} parts={bodyBack} viewBox={BODY_VIEW_BOX.back} label={backLabel} />
    </div>
  );
}
