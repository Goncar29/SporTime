import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, lazyPlugins } from "vite-plus";

interface BundledFile {
  fileName: string;
}

/** Fetches the fonts with the page, instead of only once the CSS that names them has loaded. */
const preloadFonts = {
  name: "sportime:preload-fonts",
  apply: "build" as const,
  transformIndexHtml: {
    order: "post" as const,
    handler(_html: string, { bundle }: { bundle?: Record<string, BundledFile> }) {
      return (
        Object.values(bundle ?? {})
          .map(({ fileName }) => fileName)
          // Every bundled font is one the screens use: only its latin subsets are imported.
          .filter((fileName) => fileName.endsWith(".woff2"))
          .map((fileName) => ({
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              href: `/${fileName}`,
              crossorigin: "",
            },
            injectTo: "head" as const,
          }))
      );
    },
  },
};

/**
 * The version a feedback email tells: the date and short id of the commit built, so the same commit
 * always builds the same files. Without git, as in a downloaded copy, it is unknown.
 */
function appVersion(): string {
  try {
    // A builder's log.showSignature would add gpg's words before it, on a signed commit.
    const git = ["log", "-1", "--no-show-signature", "--format=%cs (%h)", "--abbrev=7"];
    return execFileSync("git", git, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  plugins: lazyPlugins(() => [
    react(),
    preloadFonts,
    VitePWA({
      // The app decides when a new version takes over, so it never reloads during a workout.
      registerType: "prompt",
      workbox: {
        // The first worker serves the open page at once, so it works offline from the first visit.
        // Later versions still wait for the app to apply them.
        clientsClaim: true,
        // Fonts are not precached by default, and the design relies on them offline.
        globPatterns: ["**/*.{js,css,html,woff2,png,svg}"],
        // Only link previews on other sites use it, so it is not stored on the device.
        globIgnores: ["og-image.png"],
        // Firebase Hosting serves its sign-in handler here; the app shell must not answer it.
        navigateFallbackDenylist: [/^\/__\//],
      },
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Sportime",
        short_name: "Sportime",
        description: "Workout timer: stopwatch, For Time, AMRAP, EMOM, Tabata and intervals.",
        lang: "en",
        display: "standalone",
        orientation: "any",
        background_color: "#0b0d10",
        theme_color: "#0b0d10",
        start_url: ".",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ]),
  test: {
    // jsdom by default. A test file that touches no browser API starts with
    // `// @vitest-environment node`, which skips loading jsdom (about a second per file).
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Each test file starts its own worker, which loads jsdom and the setup (about a
    // second each, mostly module loading). With the default of one worker per core,
    // those starts swamp this machine: the CPU sits around 20% busy, yet every
    // process gets a fraction of a core, so App and SignedInApp tests that take
    // 0.3-1.5 s of CPU ran 5-16 s and hit the 5 s timeout. More workers only made
    // the whole run slower (the other files alone: 62 s on 1 worker, 71 s on 3,
    // 106-128 s on 11). With 2, the full run takes about 90 s instead of 142 s and
    // its slowest test about 1.7 s.
    maxWorkers: 2,
    // Only there to end a test that hangs, not to measure one: some render long lists that take jsdom
    // 2 s on an idle machine, and passed the default of 5 s whenever the machine was busy.
    testTimeout: 20_000,
  },
});
