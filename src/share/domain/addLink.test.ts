// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { readAddLink } from "./addLink";
import { contactLink } from "./contactLink";

describe("readAddLink", () => {
  it("reads the email and gives the address without it, keeping the rest", () => {
    expect(readAddLink("https://sportime.app/?lang=es&add=Bob%40Example.com#top")).toEqual({
      email: "Bob@Example.com",
      cleaned: "/?lang=es#top",
    });
    expect(readAddLink("https://sportime.app/?add=bob%40example.com")).toEqual({
      email: "bob@example.com",
      cleaned: "/",
    });
  });

  it("is null without the parameter, and has no email when it is blank", () => {
    expect(readAddLink("https://sportime.app/?lang=es")).toBeNull();
    expect(readAddLink("https://sportime.app/?add=%20")).toEqual({ email: null, cleaned: "/" });
  });

  it("reads back what a contact link holds", () => {
    const link = new URL(contactLink("ana+fit@example.com"), "https://sportime.app");
    expect(readAddLink(link.href)?.email).toBe("ana+fit@example.com");
  });
});
