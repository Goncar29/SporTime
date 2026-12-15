import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { PlateDialog } from "./PlateDialog";

afterEach(cleanup);

/** Shows the dialog for a 60 kg set, with the default bar and plates. */
function renderDialog() {
  const onCancel = vi.fn();
  const onUse = vi.fn();
  const languageStore = { get: () => "en", set: () => undefined };
  render(
    <I18nProvider store={languageStore} browserLanguages={["en"]}>
      <PlateDialog
        title="Plates for set 1 of Squat"
        weight="60"
        unit="kg"
        store={{ get: () => null, set: () => undefined }}
        onUse={onUse}
        onCancel={onCancel}
      />
    </I18nProvider>,
  );
  return { onCancel, onUse };
}

const dialog = () => screen.getByRole("dialog", { name: "Plates for set 1 of Squat" });
const backdrop = () => dialog().parentElement as HTMLElement;
const field = () => screen.getByRole("textbox", { name: "Total weight" });

it("stays open when a press begins in the field and ends on the backdrop, as when dragging to select", () => {
  const { onCancel, onUse } = renderDialog();
  fireEvent.pointerDown(field());
  fireEvent.click(backdrop());
  expect(onCancel).not.toHaveBeenCalled();
  expect(onUse).not.toHaveBeenCalled();
  expect(dialog()).toBeInTheDocument();
  expect(field()).toHaveValue("60");
});

it("cancels when a press both begins and ends on the backdrop", () => {
  const { onCancel, onUse } = renderDialog();
  fireEvent.pointerDown(backdrop());
  fireEvent.click(backdrop());
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onUse).not.toHaveBeenCalled();
});

it("cancels on a backdrop click that no press started, as an assistive-technology click", () => {
  const { onCancel, onUse } = renderDialog();
  fireEvent.click(backdrop());
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onUse).not.toHaveBeenCalled();
});
