import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import styles from "./Modal.module.css";
import { countOpenModal } from "./openModals";

/** The controls Tab moves between. */
const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const isRadio = (control: HTMLElement): control is HTMLInputElement =>
  control instanceof HTMLInputElement && control.type === "radio";

/**
 * The controls inside `dialog` that Tab stops at, in order. A radio group counts as its checked
 * option, the only one Tab reaches: else an unchecked one at either end would let focus out.
 */
function tabStops(dialog: HTMLElement | null): HTMLElement[] {
  const controls = [...(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
  const answered = new Set(
    controls
      .filter(isRadio)
      .filter(({ checked }) => checked)
      .map(({ name }) => name),
  );
  return controls.filter(
    (control) => !isRadio(control) || control.checked || !answered.has(control.name),
  );
}

/** Classes for the parts a dialog puts inside the shell, so they all look the same. */
export const modalClass = {
  /** A paragraph of muted text, like the description. */
  message: styles.message,
  /** The row of buttons at the end. */
  actions: styles.actions,
  /** A plain outlined button, like Cancel. */
  button: styles.button,
} as const;

interface ModalProps {
  /** "alertdialog" for a question that needs an answer before going on. */
  role?: "dialog" | "alertdialog";
  /** Shown as the heading, and names the dialog. */
  title: string;
  /** Shown under the title, and describes the dialog. */
  description?: string;
  /** The control focused when the dialog opens. */
  initialFocus: RefObject<HTMLElement | null>;
  /**
   * What is read comes before `initialFocus`, its button at the end: a dialog taller than the screen
   * then opens at its start, not where that button is.
   */
  opensAtStart?: boolean;
  /**
   * The title itself, for a dialog that moves the focus to it, as one with steps does on each. The
   * title can then have the focus, from code only, and is described by the description.
   */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /**
   * Called on Escape or a click on the backdrop whose press did not begin inside the dialog;
   * the caller then stops showing it.
   */
  onClose: () => void;
  /** Added to the dialog box's classes. */
  className?: string;
  children: ReactNode;
}

/**
 * The modal every dialog is shown in (plate follow-ups T2, D2): focus starts where the caller
 * chose, Tab stays inside, and when it goes, focus goes back to whatever opened it. Escape closes
 * it, and so does a click on the backdrop unless the last pointerdown began inside the dialog;
 * a click with no pointerdown before it (synthetic or assistive-technology clicks) also closes it.
 */
export function Modal({
  role = "dialog",
  title,
  description,
  initialFocus,
  opensAtStart = false,
  titleRef,
  onClose,
  className,
  children,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  /** Where the current press began: on the backdrop, inside the dialog, or none seen yet. */
  const pressedOnBackdrop = useRef<boolean | null>(null);
  /** Where the press behind the current click began, read once by the backdrop click. */
  const clickBegan = useRef<boolean | null>(null);

  useEffect(() => {
    const opener = document.activeElement;
    initialFocus.current?.focus({ preventScroll: opensAtStart });
    return () => {
      // After a deletion the opener may be gone with its entry; then there is nothing to restore.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
    // Only on opening and closing: the target is chosen once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => countOpenModal(), []);

  useEffect(() => {
    // On the document, so Escape works even if focus has somehow left the dialog.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      className={styles.backdrop}
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => {
        // A cancelled press (a touch scroll, say) ends with no click: forget where it began.
        pressedOnBackdrop.current = null;
      }}
      onClickCapture={() => {
        // Every click ends the press it belongs to, even one inside the dialog that never
        // reaches the backdrop handler, so the next click starts with nothing remembered.
        clickBegan.current = pressedOnBackdrop.current;
        pressedOnBackdrop.current = null;
      }}
      onClick={(event) => {
        // A press that began inside, like selecting a field's text and dragging out, keeps it open.
        // Only a known inside start (false) does: a click with no pointerdown (null), as synthetic
        // or assistive-technology clicks send, still closes it.
        if (event.target === event.currentTarget && clickBegan.current !== false) {
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={className ? `${styles.dialog} ${className}` : styles.dialog}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        onClick={(event) => {
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          // Controls can come and go with the content, so the ends are looked up each time.
          const stops = tabStops(dialogRef.current);
          const first = stops[0];
          const last = stops.at(-1);
          const active = document.activeElement;
          // The title comes before the first control, so going back from it leaves the dialog too.
          const atStart = active === first || (titleRef && active === titleRef.current);
          if (event.shiftKey && atStart) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <h2
          ref={titleRef}
          id={titleId}
          className={styles.title}
          tabIndex={titleRef && -1}
          aria-describedby={titleRef && description !== undefined ? descriptionId : undefined}
        >
          {title}
        </h2>
        {description !== undefined && (
          <p id={descriptionId} className={styles.message}>
            {description}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
