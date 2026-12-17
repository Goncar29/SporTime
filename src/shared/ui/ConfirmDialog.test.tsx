import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { ConfirmDialog } from "./ConfirmDialog";

const store = { get: () => "en" as const, set: () => undefined };

describe("ConfirmDialog tone", () => {
  it("is a deletion's danger by default", () => {
    render(
      <I18nProvider store={store} browserLanguages={["en"]}>
        <ConfirmDialog title="Delete?" onConfirm={() => undefined} onCancel={() => undefined} />
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: "Delete" }).className).toMatch(/danger/);
  });

  it("is the primary accent for a change that is not a deletion", () => {
    render(
      <I18nProvider store={store} browserLanguages={["en"]}>
        <ConfirmDialog
          title="Save?"
          message="Saved again."
          confirmLabel="Save"
          tone="primary"
          onConfirm={() => undefined}
          onCancel={() => undefined}
        />
      </I18nProvider>,
    );
    const confirm = screen.getByRole("button", { name: "Save" });
    expect(confirm.className).toMatch(/primary/);
    expect(confirm.className).not.toMatch(/danger/);
  });
});
