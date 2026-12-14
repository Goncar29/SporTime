// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_PLATE_SETTINGS, parsePlateSettings, togglePlate } from "./plateSettings";

describe("parsePlateSettings", () => {
  it("starts with the default bars and every standard plate marked", () => {
    expect(DEFAULT_PLATE_SETTINGS).toEqual({
      kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
      lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] },
    });
    expect(parsePlateSettings(null)).toEqual(DEFAULT_PLATE_SETTINGS);
  });

  it("keeps stored choices, sorted heaviest first", () => {
    expect(
      parsePlateSettings('{"kg":{"bar":15,"plates":[10,20]},"lb":{"bar":35,"plates":[5,45]}}'),
    ).toEqual({ kg: { bar: 15, plates: [20, 10] }, lb: { bar: 35, plates: [45, 5] } });
  });

  it("falls back to the defaults for unreadable data", () => {
    expect(parsePlateSettings("not json")).toEqual(DEFAULT_PLATE_SETTINGS);
    expect(parsePlateSettings("null")).toEqual(DEFAULT_PLATE_SETTINGS);
    expect(parsePlateSettings("[1]")).toEqual(DEFAULT_PLATE_SETTINGS);
    expect(parsePlateSettings('"kg"')).toEqual(DEFAULT_PLATE_SETTINGS);
  });

  it("falls back field by field for wrong types", () => {
    expect(parsePlateSettings('{"kg":{"bar":"15","plates":"all"},"lb":[]}')).toEqual(
      DEFAULT_PLATE_SETTINGS,
    );
    expect(parsePlateSettings('{"kg":{"bar":15}}')).toEqual({
      ...DEFAULT_PLATE_SETTINGS,
      kg: { bar: 15, plates: DEFAULT_PLATE_SETTINGS.kg.plates },
    });
    expect(parsePlateSettings('{"lb":{"plates":[25]}}')).toEqual({
      ...DEFAULT_PLATE_SETTINGS,
      lb: { bar: 45, plates: [25] },
    });
  });

  it("replaces a bar that is not offered for the unit with the default", () => {
    expect(parsePlateSettings('{"kg":{"bar":45},"lb":{"bar":20}}')).toEqual(DEFAULT_PLATE_SETTINGS);
  });

  it("drops unknown and repeated plates, and restores the full set when none is left", () => {
    expect(parsePlateSettings('{"kg":{"plates":[10,10,45,"5",7.5,2.5]}}').kg.plates).toEqual([
      10, 2.5,
    ]);
    expect(parsePlateSettings('{"kg":{"plates":[]}}').kg.plates).toEqual(
      DEFAULT_PLATE_SETTINGS.kg.plates,
    );
    expect(parsePlateSettings('{"lb":{"plates":[1.25,20]}}').lb.plates).toEqual(
      DEFAULT_PLATE_SETTINGS.lb.plates,
    );
  });
});

describe("togglePlate", () => {
  it("unmarks and marks a plate, keeping the order heaviest first", () => {
    const without = togglePlate(DEFAULT_PLATE_SETTINGS, "kg", 15);
    expect(without.kg.plates).toEqual([25, 20, 10, 5, 2.5, 1.25]);
    expect(without.lb).toEqual(DEFAULT_PLATE_SETTINGS.lb);
    expect(togglePlate(without, "kg", 15).kg.plates).toEqual(DEFAULT_PLATE_SETTINGS.kg.plates);
  });

  it("keeps the last marked plate and ignores sizes that are not standard", () => {
    const single = { ...DEFAULT_PLATE_SETTINGS, lb: { bar: 45, plates: [10] } };
    expect(togglePlate(single, "lb", 10)).toEqual(single);
    expect(togglePlate(DEFAULT_PLATE_SETTINGS, "lb", 20)).toEqual(DEFAULT_PLATE_SETTINGS);
  });
});
