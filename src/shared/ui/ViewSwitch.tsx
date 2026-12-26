import styles from "./ViewSwitch.module.css";

interface ViewSwitchProps<View extends string> {
  /** What a screen reader calls the group, which tells one switch from another on the screen. */
  label: string;
  views: readonly View[];
  names: Record<View, string>;
  shown: View;
  onShow: (view: View) => void;
}

/** A row of buttons of which one is pressed: History's views, and those of its Progress chart. */
export function ViewSwitch<View extends string>({
  label,
  views,
  names,
  shown,
  onShow,
}: ViewSwitchProps<View>) {
  return (
    <div className={styles.views} role="group" aria-label={label}>
      {views.map((view) => (
        <button
          key={view}
          className={styles.view}
          aria-pressed={view === shown}
          onClick={() => {
            onShow(view);
          }}
        >
          {names[view]}
        </button>
      ))}
    </div>
  );
}
