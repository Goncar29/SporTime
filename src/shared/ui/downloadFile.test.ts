import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vite-plus/test";
import { downloadInBrowser, REVOKE_AFTER_MS } from "./downloadFile";

/** The Blob's bytes; this test DOM's Blob has no `arrayBuffer()`. */
const bytesOf = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as ArrayBuffer);
    };
    reader.onerror = () => {
      reject(reader.error);
    };
    reader.readAsArrayBuffer(blob);
  });

/** The real Blob URL functions, which no test may leave replaced. */
const blobUrlFunction = (name: "createObjectURL" | "revokeObjectURL"): unknown =>
  Reflect.get(URL, name);
const realCreateObjectURL = blobUrlFunction("createObjectURL");
const realRevokeObjectURL = blobUrlFunction("revokeObjectURL");

describe("downloadInBrowser (D6)", () => {
  const created: Blob[] = [];
  let revokeObjectURL: MockInstance<typeof URL.revokeObjectURL>;

  beforeEach(() => {
    vi.useFakeTimers();
    created.length = 0;
    // Spies, so cleanup puts the real functions back.
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      created.push(blob as Blob);
      return "blob:sportime/1";
    });
    revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    // Cleanup puts the real functions back for every other test.
    expect(blobUrlFunction("createObjectURL")).toBe(realCreateObjectURL);
    expect(blobUrlFunction("revokeObjectURL")).toBe(realRevokeObjectURL);
  });

  it("saves the text under its name with a temporary download link, then frees the URL", async () => {
    const clicked: { href: string; download: string; attached: boolean }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download, attached: this.isConnected });
    });

    downloadInBrowser("sportime-2026-12-10.csv", "\uFEFFFecha;Tipo\r\n", "text/csv;charset=utf-8");

    expect(clicked).toEqual([
      { href: "blob:sportime/1", download: "sportime-2026-12-10.csv", attached: true },
    ]);
    expect(created).toHaveLength(1);
    expect(created[0]!.type).toBe("text/csv;charset=utf-8");
    // The link is gone at once; the URL lives a minute longer, so the browser can still read it.
    expect(document.querySelector("a[download]")).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:sportime/1");

    // Read with the byte order mark kept, which spreadsheets need to read UTF-8 (D1).
    vi.useRealTimers();
    const bytes = await bytesOf(created[0]!);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe(
      "\uFEFFFecha;Tipo\r\n",
    );
  });

  it("keeps the file's URL alive for a minute, for browsers that read it late (iOS, installed app)", () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    expect(REVOKE_AFTER_MS).toBe(60_000);

    downloadInBrowser("sportime-2026-12-10.json", "{}", "application/json");

    vi.advanceTimersByTime(59_999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:sportime/1");
  });
});
