// @vitest-environment node
import firebaseConfig from "../../../firebase.json";
import indexHtml from "../../../index.html?raw";
import securityTxt from "../../../public/security.txt?raw";
import { CONTACT_EMAIL } from "../domain/contactEmail";
import { authDomainFor } from "../firebase/firebaseApp";

interface HeaderRule {
  source?: string;
  regex?: string;
  headers: { key: string; value: string }[];
}

/** Each Hosting site the app is deployed to, by deploy target. */
const sites = new Map(firebaseConfig.hosting.map(({ target, ...site }) => [target, site]));
const live = sites.get("live");
if (!live) throw new Error("No hosting entry for the live site");
const rules: HeaderRule[] = live.headers;

/** The rule that protects the app's pages: the one that sends the Content-Security-Policy. */
function pageRule(): HeaderRule {
  const rule = rules.find(({ headers }) =>
    headers.some(({ key }) => key === "Content-Security-Policy"),
  );
  if (!rule) throw new Error("No hosting rule sends a Content-Security-Policy");
  return rule;
}

function header(rule: HeaderRule, key: string): string | undefined {
  return rule.headers.find((entry) => entry.key === key)?.value;
}

function policy(): Map<string, string[]> {
  const value = header(pageRule(), "Content-Security-Policy") ?? "";
  return new Map(
    value
      .split(";")
      .map((directive) => directive.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name ?? "", sources]),
  );
}

/** Hosting matches the regex against the path only. */
const coversPath = (path: string) => new RegExp(pageRule().regex ?? "$^").test(path);

describe("hosting headers", () => {
  it("sends a full policy that allows only what the app loads", () => {
    expect(Object.fromEntries(policy())).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "https://apis.google.com"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "font-src": ["'self'"],
      "img-src": ["'self'", "https://*.googleusercontent.com", "https://www.google.com"],
      "connect-src": [
        "'self'",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://firestore.googleapis.com",
      ],
      "frame-src": ["'self'", "https://sportime-4dc6e.firebaseapp.com"],
      // Cue tones play as generated WAV clips, so Android lowers the music under them.
      "media-src": ["'self'", "blob:"],
      "worker-src": ["'self'"],
      "manifest-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'none'"],
      "form-action": ["'none'"],
      "frame-ancestors": ["'none'"],
    });
  });

  it("never lets inline or evaluated scripts run", () => {
    const scripts = policy().get("script-src");

    expect(scripts).toBeDefined();
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts).not.toContain("data:");
    expect(scripts).not.toContain("*");
  });

  it("needs no inline script: the page's only script without a file is data", () => {
    const inlineScripts = [...indexHtml.matchAll(/<script\b([^>]*)>/g)]
      .map(([, attributes]) => attributes ?? "")
      .filter((attributes) => !/\ssrc=/.test(attributes));

    expect(inlineScripts).toEqual([' type="application/ld+json"']);
  });

  it("lets the page frame the Google sign-in helper from the project's auth domain", () => {
    const frames = policy().get("frame-src");

    // On the hosting domains the helper is on the app's own origin; elsewhere on the project's domain.
    expect(authDomainFor("sportime-4dc6e.web.app")).toBe("sportime-4dc6e.web.app");
    expect(frames).toContain("'self'");
    expect(frames).toContain(`https://${authDomainFor("localhost")}`);
  });

  it("allows every origin the page connects to ahead of time", () => {
    const preconnected = [...indexHtml.matchAll(/rel="preconnect" href="([^"]+)"/g)].map(
      ([, href]) => href,
    );
    const allowed = [...(policy().get("script-src") ?? []), ...(policy().get("frame-src") ?? [])];

    expect(preconnected.length).toBeGreaterThan(0);
    for (const origin of preconnected) expect(allowed).toContain(origin);
  });

  it("still forbids every site from framing the app", () => {
    expect(policy().get("frame-ancestors")).toEqual(["'none'"]);
    expect(header(pageRule(), "X-Frame-Options")).toBe("DENY");
  });

  it("turns off the device features the app never uses, and none it does (security-upkeep S2)", () => {
    const features = (header(pageRule(), "Permissions-Policy") ?? "").split(", ");
    expect(features).toEqual(
      [
        "accelerometer",
        "camera",
        "display-capture",
        "geolocation",
        "gyroscope",
        "hid",
        "magnetometer",
        "microphone",
        "midi",
        "payment",
        "serial",
        "usb",
      ].map((feature) => `${feature}=()`),
    );
    // The screen that stays on, the cues and the copy buttons need these.
    for (const used of ["screen-wake-lock", "autoplay", "clipboard-write"]) {
      expect(features.join()).not.toContain(used);
    }
  });

  it("keeps other sites' windows apart, but not the pop-up of the Google sign-in (security-upkeep S2)", () => {
    // With "same-origin" the app would take the pop-up for closed at once, and the sign-in for cancelled.
    expect(header(pageRule(), "Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
  });

  it("sends each new header once, only from the rule that leaves /__/ out (security-upkeep S2)", () => {
    for (const name of ["Permissions-Policy", "Cross-Origin-Opener-Policy"]) {
      const senders = rules.flatMap((rule) =>
        rule.headers.filter(({ key }) => key === name).map(() => rule),
      );
      expect(senders, name).toEqual([pageRule()]);
    }
  });

  it("still leaves Firebase's own sign-in pages under /__/ without the app's policy", () => {
    for (const path of ["/", "/index.html", "/sw.js", "/assets/index.js", "/_", "/_x", "/x__"]) {
      expect(coversPath(path), path).toBe(true);
    }
    for (const path of ["/__/auth/iframe", "/__/auth/handler", "/__/firebase/init.json"]) {
      expect(coversPath(path), path).toBe(false);
    }
  });

  it("still sends nosniff, the referrer policy and the cache rules", () => {
    expect(header(pageRule(), "X-Content-Type-Options")).toBe("nosniff");
    expect(header(pageRule(), "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(rules.find((rule) => rule.source === "**")?.headers).toEqual([
      { key: "Cache-Control", value: "no-cache" },
    ]);
    expect(rules.find((rule) => rule.source === "/assets/**")?.headers).toEqual([
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ]);
  });
});

describe("security.txt (security-upkeep S2)", () => {
  it("is served at its standard address, before the rule that answers everything with the app", () => {
    // From a file of another name, not to depend on how Hosting ignores names that start with a dot.
    expect(live.rewrites[0]).toEqual({
      source: "/.well-known/security.txt",
      destination: "/security.txt",
    });
    expect(live.rewrites.at(-1)?.destination).toBe("/index.html");
  });

  it("is deployed, with no redirect on its address, and dotfiles still stay out", () => {
    expect(live.ignore).toEqual(["firebase.json", "**/.*", "**/node_modules/**"]);
    expect(live).not.toHaveProperty("redirects");
  });

  // It fails on the day it expires, as a reminder: write a new date, at most a year away.
  it("has not expired, and holds for a year at most", () => {
    const expires = [...securityTxt.matchAll(/^Expires: (.+)$/gm)].map(([, date]) => date!);
    expect(expires).toHaveLength(1);
    const left = Date.parse(expires[0]!) - Date.now();
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(366 * 24 * 60 * 60 * 1_000);
  });

  it("says whom to write to, and until when it holds", () => {
    const fields = new Map(
      securityTxt
        .trim()
        .split("\n")
        .map((line) => line.split(/: (.*)/s).slice(0, 2) as [string, string]),
    );
    expect([...fields.keys()]).toEqual(["Contact", "Expires", "Preferred-Languages", "Canonical"]);
    expect(fields.get("Contact")).toBe(`mailto:${CONTACT_EMAIL}`);
    expect(fields.get("Expires")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(fields.get("Canonical")).toBe("https://sportime-4dc6e.web.app/.well-known/security.txt");
  });
});

describe("hosting sites", () => {
  it("serves the test site exactly as the live site, so what is tried there is what ships", () => {
    expect([...sites.keys()].sort()).toEqual(["live", "pruebas"]);
    expect(sites.get("pruebas")).toEqual(live);
  });
});
