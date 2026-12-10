import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { downloadInBrowser } from "./downloadFile";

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

describe("downloadInBrowser (D6)", () => {
  const created: Blob[] = [];
  const createObjectURL = vi.fn((blob: Blob) => {
    created.push(blob);
    return "blob:sportime/1";
  });
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    created.length = 0;
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
    // The link is gone at once; the URL lives a moment longer, so the browser can still read it.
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
});
