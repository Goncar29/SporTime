import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import bodyPathsSource from "./bodyPaths.ts?raw";
import { MuscleMap, type MuscleMapProps } from "./MuscleMap";
import type { MuscleGroupId } from "./types";

const labels: Record<MuscleGroupId, string> = {
  chest: "Chest",
  deltoids: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  trapezius: "Trapezius",
  upperBack: "Upper back",
  lowerBack: "Lower back",
  glutes: "Glutes",
  quadriceps: "Quadriceps",
  hamstrings: "Hamstrings",
  adductors: "Adductors",
  calves: "Calves",
  tibialis: "Tibialis",
};

function renderMap(props: Partial<MuscleMapProps> = {}) {
  const onSelect = vi.fn<(group: MuscleGroupId) => void>();
  const result = render(
    <MuscleMap
      levels={{}}
      labels={labels}
      frontLabel="Front"
      backLabel="Back"
      onSelect={onSelect}
      {...props}
    />,
  );
  const front = screen.getByRole("figure", { name: "Front" });
  const back = screen.getByRole("figure", { name: "Back" });
  return { ...result, onSelect, front, back };
}

/** The accessible names of the groups a view offers, in drawing order. */
const groupNames = (view: HTMLElement) =>
  within(view)
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"));

describe("MuscleMap", () => {
  it("draws the front and the back, each offering the groups it shows", () => {
    const { front, back } = renderMap();
    expect(groupNames(front)).toEqual([
      "Chest",
      "Obliques",
      "Abs",
      "Biceps",
      "Triceps",
      "Trapezius",
      "Shoulders",
      "Adductors",
      "Quadriceps",
      "Tibialis",
      "Calves",
      "Forearms",
    ]);
    expect(groupNames(back)).toEqual([
      "Trapezius",
      "Shoulders",
      "Upper back",
      "Triceps",
      "Lower back",
      "Forearms",
      "Glutes",
      "Adductors",
      "Hamstrings",
      "Calves",
    ]);
    // The source's view boxes: one figure of 724 by 1448 each, the back drawn to the right.
    expect(front.querySelector("svg")).toHaveAttribute("viewBox", "0 0 724 1448");
    expect(back.querySelector("svg")).toHaveAttribute("viewBox", "724 0 724 1448");
  });

  it("colors each worked group by the quartile of its level, on both sides and in both views", () => {
    const { front, back } = renderMap({
      levels: { deltoids: 1, chest: 0.5, biceps: 0.25, triceps: 0.26, calves: 0.1, forearms: 0.76 },
    });
    const expected: [MuscleGroupId, string, number][] = [
      ["deltoids", "4", 2],
      ["chest", "2", 1],
      ["biceps", "1", 1],
      ["triceps", "2", 2],
      ["calves", "1", 2],
      ["forearms", "4", 2],
    ];
    for (const [group, step, views] of expected) {
      const groups = [front, back].flatMap((view) =>
        within(view).queryAllByRole("button", { name: labels[group] }),
      );
      expect(groups, group).toHaveLength(views);
      for (const element of groups) {
        expect(element, group).toHaveAttribute("data-intensity", step);
        // Every path of the group is in it: the figure's left and right.
        const sides = [...element.querySelectorAll("path")].map((path) =>
          path.getAttribute("data-side"),
        );
        expect(sides, group).toContain("left");
        expect(sides, group).toContain("right");
      }
    }
  });

  it("leaves absent, zero and invalid levels neutral", () => {
    const { container } = renderMap({ levels: { quadriceps: 0, abs: -1, glutes: Number.NaN } });
    const groups = container.querySelectorAll("[data-group]");
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) expect(group).toHaveAttribute("data-intensity", "0");
  });

  it("calls onSelect with the group when it is clicked, or activated with Enter or Space", () => {
    const { back, front, onSelect } = renderMap();
    fireEvent.click(within(back).getByRole("button", { name: "Upper back" }));
    expect(onSelect).toHaveBeenLastCalledWith("upperBack");

    const chest = within(front).getByRole("button", { name: "Chest" });
    expect(chest).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(chest, { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("chest");
    fireEvent.keyDown(within(back).getByRole("button", { name: "Hamstrings" }), { key: " " });
    expect(onSelect).toHaveBeenLastCalledWith("hamstrings");

    fireEvent.keyDown(chest, { key: "a" });
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it("draws the regions that are not muscle groups neutral and not interactive", () => {
    const { container, onSelect } = renderMap({ levels: { deltoids: 1 } });
    for (const slug of ["head", "hair", "neck", "hands", "knees", "ankles", "feet"]) {
      const regions = container.querySelectorAll(`[data-slug="${slug}"]`);
      expect(regions.length, slug).toBeGreaterThan(0);
      for (const region of regions) {
        expect(region, slug).not.toHaveAttribute("role");
        expect(region, slug).not.toHaveAttribute("tabindex");
        expect(region, slug).not.toHaveAttribute("data-intensity");
        expect(region.closest("[role=button]"), slug).toBeNull();
        expect(region.querySelectorAll("path").length, slug).toBeGreaterThan(0);
        fireEvent.click(region);
      }
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("outlines the selected group and marks it pressed", () => {
    const { container, front, back } = renderMap({ selected: "triceps" });
    for (const view of [front, back]) {
      for (const button of within(view).getAllByRole("button")) {
        const pressed = button.getAttribute("aria-label") === "Triceps" ? "true" : "false";
        expect(button).toHaveAttribute("aria-pressed", pressed);
      }
    }
    const outlines = container.querySelectorAll("[data-outline]");
    expect(outlines).toHaveLength(2);
    for (const outline of outlines) {
      expect(outline).toHaveAttribute("data-outline", "triceps");
      expect(outline).toHaveAttribute("aria-hidden", "true");
      expect(outline.querySelectorAll("path").length).toBeGreaterThanOrEqual(2);
    }
  });

  it("outlines nothing when no group is selected", () => {
    const { container } = renderMap();
    expect(container.querySelectorAll("[data-outline]")).toHaveLength(0);
  });

  it("offers no buttons without onSelect, yet still colors and names the groups", () => {
    const { container, front } = renderMap({ onSelect: undefined, levels: { chest: 1 } });
    expect(within(front).queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("[tabindex]")).toBeNull();
    expect(container.querySelector('[data-group="chest"]')).toHaveAttribute("data-intensity", "4");
  });
});

describe("bodyPaths", () => {
  it("keeps the source's MIT notice and address next to the copied data (D1)", () => {
    expect(bodyPathsSource).toContain(
      "https://github.com/HichamELBSI/react-native-body-highlighter",
    );
    expect(bodyPathsSource).toContain("MIT License\n\nCopyright (c) 2022 ELABBASSI Hicham\n");
    expect(bodyPathsSource).toContain(
      "The above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.",
    );
    expect(bodyPathsSource).toContain(
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND',
    );
  });
});
