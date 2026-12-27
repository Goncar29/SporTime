import styles from "./TapShield.module.css";

/**
 * Takes the taps of the moment after it appears. A double tap on what opens or closes a sheet would
 * otherwise press what is there next: in training, Set done under the sheet's Save. It is not seen,
 * and neither the keyboard nor a screen reader meets it.
 */
export function TapShield() {
  return (
    <div
      className={styles.shield}
      aria-hidden="true"
      onMouseDown={(event) => {
        // Else the press would take the focus from where it was just put.
        event.preventDefault();
      }}
    />
  );
}
