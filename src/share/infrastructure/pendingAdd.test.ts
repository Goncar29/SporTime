import { beforeEach, describe, expect, it } from "vite-plus/test";
import { capturePendingAdd, sessionPendingAdd } from "./pendingAdd";

describe("pending add", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("keeps the email of an add link for this tab, through a sign-in, and cleans the address", () => {
    window.history.replaceState(null, "", "/?add=Bob%40Example.com#top");
    capturePendingAdd();
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#top");
    expect(sessionPendingAdd().read()).toBe("Bob@Example.com");

    sessionPendingAdd().clear();
    expect(sessionPendingAdd().read()).toBeNull();
  });

  it("leaves the address and any earlier add alone without an add link", () => {
    window.history.replaceState(null, "", "/?add=bob%40example.com");
    capturePendingAdd();
    window.history.replaceState(null, "", "/?lang=es");
    capturePendingAdd();
    expect(window.location.search).toBe("?lang=es");
    expect(sessionPendingAdd().read()).toBe("bob@example.com");
  });
});
