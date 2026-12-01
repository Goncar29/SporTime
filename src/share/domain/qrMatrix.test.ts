// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { qrMatrix } from "./qrMatrix";

/** A finder pattern: a dark 7x7 ring around a light ring around a dark 3x3 centre. */
function hasFinderAt(matrix: boolean[][], top: number, left: number): boolean {
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 7; col++) {
      const ring = Math.max(Math.abs(row - 3), Math.abs(col - 3));
      if (matrix[top + row]?.[left + col] !== (ring !== 2)) return false;
    }
  }
  return true;
}

describe("qrMatrix", () => {
  it("draws a square QR code with a finder pattern in three corners", () => {
    const matrix = qrMatrix("https://sportime-4dc6e.web.app/");
    const size = matrix.length;
    expect((size - 21) % 4).toBe(0);
    for (const row of matrix) expect(row).toHaveLength(size);
    expect(hasFinderAt(matrix, 0, 0)).toBe(true);
    expect(hasFinderAt(matrix, 0, size - 7)).toBe(true);
    expect(hasFinderAt(matrix, size - 7, 0)).toBe(true);
    expect(hasFinderAt(matrix, size - 7, size - 7)).toBe(false);
  });

  it("grows with the text, so a long address still fits", () => {
    const short = qrMatrix("https://a.app/");
    const long = qrMatrix(`https://sportime-4dc6e.web.app/?add=${"a".repeat(120)}%40example.com`);
    expect(long.length).toBeGreaterThan(short.length);
  });
});
