import { beforeEach, describe, expect, it } from "vite-plus/test";
import { INVALID_WEIGHT_STEP, type WeightStep } from "../domain/weightStep";
import { createFakeWeightSteps, fakeWeightStepsReadKey } from "./fakeWeightSteps";

const press: WeightStep = { key: "press banca", step: 5, unit: "kg" };
const curl: WeightStep = { key: "curl", step: 1, unit: "lb" };

beforeEach(() => {
  localStorage.clear();
});

describe("createFakeWeightSteps", () => {
  it("lists steps by key and replaces, removes and keeps them per user", async () => {
    const steps = createFakeWeightSteps("u1");
    const seen: unknown[] = [];
    steps.subscribe(
      (...told) => {
        seen.push(told);
      },
      () => undefined,
    );
    await steps.save({ ...press, step: 1 });
    await steps.save(curl);
    await steps.save(press);
    expect(seen.at(-1)).toEqual([[curl, press], "server"]);
    await steps.remove(press.key);
    await steps.remove("never set");
    expect(seen.at(-1)).toEqual([[curl], "server"]);
    expect(Object.keys(localStorage)).toEqual(["sportime.fakeWeightSteps.u1"]);
  });

  it("refuses what the real one refuses, storing nothing", async () => {
    const steps = createFakeWeightSteps("u1");
    await expect(steps.save({ ...press, step: 0 })).rejects.toThrow(INVALID_WEIGHT_STEP);
    await expect(steps.save({ ...press, key: "" })).rejects.toThrow(INVALID_WEIGHT_STEP);
    await expect(steps.remove("")).rejects.toThrow(INVALID_WEIGHT_STEP);
    expect(localStorage).toHaveLength(0);
  });

  it("is read as the test says, under its own key", () => {
    expect(fakeWeightStepsReadKey("u1")).toBe("sportime.fakeWeightSteps.u1.read");
    localStorage.setItem(fakeWeightStepsReadKey("u1"), "failed");
    const errors: string[] = [];
    createFakeWeightSteps("u1").subscribe(
      () => undefined,
      ({ message }) => {
        errors.push(message);
      },
    );
    expect(errors).toEqual(["The fake weight steps cannot be read"]);
  });
});
