import qrcode from "qrcode-generator";

/**
 * The modules of a QR code for the text, by row: true is dark. Its size grows with the text,
 * and medium error correction keeps it readable from a screen with some glare.
 */
export function qrMatrix(text: string): boolean[][] {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => code.isDark(row, col)),
  );
}
