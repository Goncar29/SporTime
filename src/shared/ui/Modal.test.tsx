import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { Modal } from "./Modal";
import { useModalOpen } from "./openModals";

afterEach(cleanup);

/** An opener button, and the modal it shows with a field, a Save button and a Cancel button. */
function Harness({
  role,
  onClose = () => {},
  extra = false,
}: {
  role?: "dialog" | "alertdialog";
  onClose?: () => void;
  extra?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const close = () => {
    onClose();
    setOpen(false);
  };
  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
        }}
      >
        Open
      </button>
      {open && (
        <Modal
          role={role}
          title="Rename"
          description="Pick a new name."
          initialFocus={fieldRef}
          onClose={close}
        >
          <input ref={fieldRef} aria-label="Name" />
          <button disabled>Disabled</button>
          {extra && (
            <button
              onClick={() => {
                setMore(true);
              }}
            >
              More
            </button>
          )}
          {more && <button>Added</button>}
          <button onClick={close}>Cancel</button>
        </Modal>
      )}
    </>
  );
}

/** Opens the modal from a focused opener, as a browser focuses the button it clicks. */
function open() {
  const opener = screen.getByRole("button", { name: "Open" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

const backdrop = () => screen.getByRole("dialog").parentElement as HTMLElement;

it("is a modal dialog named by its title and described by its description", () => {
  render(<Harness />);
  open();
  const dialog = screen.getByRole("dialog", { name: "Rename" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(dialog).toHaveAccessibleDescription("Pick a new name.");
  expect(screen.getByRole("heading", { level: 2, name: "Rename" })).toBeInTheDocument();
});

it("can be an alert dialog", () => {
  render(<Harness role="alertdialog" />);
  open();
  expect(screen.getByRole("alertdialog", { name: "Rename" })).toHaveAttribute("aria-modal", "true");
});

it("focuses the control the caller chose, and gives focus back to the opener on close", () => {
  render(<Harness />);
  const opener = open();
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it("closes with Escape, even when focus has left the dialog", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  const opener = open();
  (document.activeElement as HTMLElement).blur();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it("ignores other keys", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("keeps Tab and Shift+Tab inside the dialog, skipping disabled controls", () => {
  render(<Harness />);
  open();
  const field = screen.getByRole("textbox", { name: "Name" });
  const cancel = screen.getByRole("button", { name: "Cancel" });
  fireEvent.keyDown(field, { key: "Tab", shiftKey: true });
  expect(cancel).toHaveFocus();
  fireEvent.keyDown(cancel, { key: "Tab" });
  expect(field).toHaveFocus();
});

it("can start on its title, which says the description, and Shift+Tab from it stays inside", () => {
  const Titled = () => {
    const titleRef = useRef<HTMLHeadingElement>(null);
    return (
      <Modal
        title="Timers"
        description="Step 2 of 4"
        initialFocus={titleRef}
        titleRef={titleRef}
        onClose={() => {}}
      >
        <button>First</button>
        <button>Last</button>
      </Modal>
    );
  };
  render(<Titled />);
  const title = screen.getByRole("heading", { level: 2, name: "Timers" });
  expect(title).toHaveFocus();
  expect(title).toHaveAccessibleDescription("Step 2 of 4");
  // Focusable from code only: Tab never stops at it.
  expect(title).toHaveAttribute("tabindex", "-1");
  fireEvent.keyDown(title, { key: "Tab", shiftKey: true });
  expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
});

it("leaves the title out of the focus order, undescribed, unless asked", () => {
  render(<Harness />);
  open();
  const title = screen.getByRole("heading", { level: 2, name: "Rename" });
  expect(title).not.toHaveAttribute("tabindex");
  expect(title).not.toHaveAttribute("aria-describedby");
});

it("tells whether a dialog is open", () => {
  const Told = () => <p>{useModalOpen() ? "open" : "none"}</p>;
  render(
    <>
      <Told />
      <Harness />
    </>,
  );
  expect(screen.getByText("none")).toBeInTheDocument();
  open();
  expect(screen.getByText("open")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByText("none")).toBeInTheDocument();
});

it("leaves Tab alone between the ends, for the browser to move", () => {
  render(<Harness />);
  open();
  const field = screen.getByRole("textbox", { name: "Name" });
  const event = fireEvent.keyDown(field, { key: "Tab" });
  expect(event).toBe(true);
  expect(field).toHaveFocus();
});

it("finds the ends of the Tab loop again when the content changes", () => {
  render(<Harness extra />);
  open();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const field = screen.getByRole("textbox", { name: "Name" });
  const cancel = screen.getByRole("button", { name: "Cancel" });
  const added = screen.getByRole("button", { name: "Added" });
  added.focus();
  expect(fireEvent.keyDown(added, { key: "Tab" })).toBe(true);
  cancel.focus();
  fireEvent.keyDown(cancel, { key: "Tab" });
  expect(field).toHaveFocus();
});

it("closes when a press both begins and ends on the backdrop", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  const opener = open();
  fireEvent.pointerDown(backdrop());
  fireEvent.click(backdrop());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it("stays open when a press begins inside the dialog and ends on the backdrop", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  fireEvent.pointerDown(screen.getByRole("textbox", { name: "Name" }));
  fireEvent.click(backdrop());
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();

  // The next whole press on the backdrop still closes it.
  fireEvent.pointerDown(backdrop());
  fireEvent.click(backdrop());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("stays open when a press begins on the backdrop and ends inside the dialog", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  fireEvent.pointerDown(backdrop());
  fireEvent.click(screen.getByRole("dialog"));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("stays open on clicks inside the dialog, and does not pass them on", () => {
  const onClose = vi.fn();
  const outer = vi.fn();
  render(
    <div onClick={outer}>
      <Harness onClose={onClose} />
    </div>,
  );
  open();
  outer.mockClear();
  const field = screen.getByRole("textbox", { name: "Name" });
  fireEvent.pointerDown(field);
  fireEvent.click(field);
  expect(onClose).not.toHaveBeenCalled();
  expect(outer).not.toHaveBeenCalled();
});

it("closes on a backdrop click that no press started, as a synthetic click", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  fireEvent.click(backdrop());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("forgets a press that ended inside, so a later synthetic backdrop click still closes", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  const field = screen.getByRole("textbox", { name: "Name" });
  fireEvent.pointerDown(field);
  fireEvent.click(field);
  fireEvent.click(backdrop());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("forgets a cancelled press, so a later synthetic backdrop click still closes", () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  open();
  fireEvent.pointerDown(screen.getByRole("textbox", { name: "Name" }));
  fireEvent.pointerCancel(screen.getByRole("textbox", { name: "Name" }));
  fireEvent.click(backdrop());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("keeps Tab inside when a radio group comes first: only its checked option can be tabbed to", () => {
  function Radios() {
    const checkedRef = useRef<HTMLInputElement>(null);
    return (
      <Modal title="Pick" initialFocus={checkedRef} onClose={() => {}}>
        <input type="radio" name="size" aria-label="Small" />
        <input ref={checkedRef} type="radio" name="size" aria-label="Large" defaultChecked />
        <button>Save</button>
      </Modal>
    );
  }
  render(<Radios />);
  const large = screen.getByRole("radio", { name: "Large" });
  const save = screen.getByRole("button", { name: "Save" });
  expect(large).toHaveFocus();
  fireEvent.keyDown(large, { key: "Tab", shiftKey: true });
  expect(save).toHaveFocus();
  fireEvent.keyDown(save, { key: "Tab" });
  expect(large).toHaveFocus();
});
