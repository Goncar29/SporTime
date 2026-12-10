/** Saves text as a file the user downloads, named `name` (D6). */
export type DownloadFile = (name: string, text: string, mime: string) => void;

/**
 * How long the file's URL outlives the click: a minute, because iOS Safari and installed apps
 * may read the file well after the click, and a freed URL would lose the download.
 */
export const REVOKE_AFTER_MS = 60_000;

/**
 * The browser's own download: the text as a Blob behind a temporary URL, saved through a
 * `<a download>` that is clicked and removed at once; the URL is freed a minute later.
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
