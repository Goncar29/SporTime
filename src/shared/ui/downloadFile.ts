/** Saves text as a file the user downloads, named `name` (D6). */
export type DownloadFile = (name: string, text: string, mime: string) => void;

/** How long the file's URL outlives the click, so a slow browser can still read it. */
const REVOKE_AFTER_MS = 1000;

/**
 * The browser's own download: the text as a Blob behind a temporary URL, saved through a
 * `<a download>` that is clicked and removed at once; the URL is freed a moment later.
 */
export const downloadInBrowser: DownloadFile = (name, text, mime) => {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, REVOKE_AFTER_MS);
  }
};
