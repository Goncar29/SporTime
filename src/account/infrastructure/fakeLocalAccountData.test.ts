import { beforeEach, expect, it } from "vite-plus/test";
import { createFakeLocalAccountData } from "./fakeLocalAccountData";

const kept = {
  "sportime.language": "es",
  "sportime.seenRoutines.other": '["c9"]',
  "sportime.outbox.blocked.other": '[{"id":"x","draft":{}}]',
  "sportime.training.other": '{"routine":"Push"}',
};

beforeEach(() => {
  localStorage.clear();
});

it("erases on sign-out what the production sign-out erases: seen marks and held blocks (L69 A3)", async () => {
  localStorage.setItem("sportime.seenRoutines.me", '["c1"]');
  localStorage.setItem(
    "sportime.outbox.blocked.me",
    '[{"id":"alice","draft":{"uid":"alice","name":"Alice","email":"alice@example.com"}}]',
  );
  Object.entries(kept).forEach(([key, value]) => {
    localStorage.setItem(key, value);
  });

  await createFakeLocalAccountData("me").erase();

  expect(localStorage.getItem("sportime.seenRoutines.me")).toBeNull();
  expect(localStorage.getItem("sportime.outbox.blocked.me")).toBeNull();
  // Other accounts and the device's own settings stay.
  expect(Object.fromEntries(Object.entries(localStorage))).toEqual(kept);
});

it("erases the training in progress kept on the device (T11, S13)", async () => {
  localStorage.setItem("sportime.training.me", '{"routine":"Push"}');
  Object.entries(kept).forEach(([key, value]) => {
    localStorage.setItem(key, value);
  });

  await createFakeLocalAccountData("me").erase();

  expect(localStorage.getItem("sportime.training.me")).toBeNull();
  expect(Object.fromEntries(Object.entries(localStorage))).toEqual(kept);
});

it("erases every timer and the rest in progress kept on the device (gym-mode D1, D5)", async () => {
  localStorage.setItem("sportime.timer#run1.me", '{"id":"run1"}');
  localStorage.setItem("sportime.timer#run2.me", '{"id":"run2"}');
  localStorage.setItem("sportime.rest.me", '{"seconds":90}');
  const others = {
    ...kept,
    "sportime.timer#run1.other": "{}",
    "sportime.timer#run1.not.me": "{}",
    "sportime.rest.other": "{}",
  };
  Object.entries(others).forEach(([key, value]) => {
    localStorage.setItem(key, value);
  });

  await createFakeLocalAccountData("me").erase();

  expect(Object.fromEntries(Object.entries(localStorage))).toEqual(others);
});

it("keeps sign-out as it was otherwise: nothing waits to be sent, and nothing is cached", async () => {
  const local = createFakeLocalAccountData("me");
  await expect(local.sendPending()).resolves.toBe("sent");
  expect(() => {
    local.discardPending();
    local.eraseOnNextStart();
    local.keepOnNextStart();
  }).not.toThrow();
});
