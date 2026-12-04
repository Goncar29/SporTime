/** Puts text on the system clipboard; rejects when the browser cannot or will not (S9). */
export type CopyText = (text: string) => Promise<void>;

/**
 * The browser's clipboard. It is missing on pages not served securely and in old browsers, and
 * writing can be refused by a permission, so either rejects.
 */
export const copyToClipboard: CopyText = async (text) => {
  const { clipboard } = navigator as { clipboard?: Partial<Clipboard> };
  if (typeof clipboard?.writeText !== "function") throw new Error("No clipboard to copy to");
  await clipboard.writeText(text);
};
