import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { HelpTopic } from "../domain/helpTopic";
import { HelpDialog } from "./HelpDialog";

interface OpenHelp {
  topic: HelpTopic;
  opener: HTMLElement;
}

/**
 * Opens a topic's help (D1) from a list of topics, as the guide and What's new do: `open` goes on
 * each control's click, and `dialog` is rendered next to the list. When the help closes, focus goes
 * back to the control that opened it, even where a click does not focus a button, as in Safari.
 */
export function useTopicHelp() {
  const [shown, setShown] = useState<OpenHelp | null>(null);
  const lastOpener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // After the dialog's own cleanup, which gives focus to whatever was focused when it opened.
    if (shown) lastOpener.current = shown.opener;
    else if (lastOpener.current) {
      const opener = lastOpener.current;
      lastOpener.current = null;
      opener.focus();
    }
  }, [shown]);

  return {
    /** Whether a help is open, over whatever listed it. */
    isOpen: shown !== null,
    open: (topic: HelpTopic) => (event: MouseEvent<HTMLElement>) => {
      setShown({ topic, opener: event.currentTarget });
    },
    dialog: shown && (
      <HelpDialog
        topics={[shown.topic]}
        onClose={() => {
          setShown(null);
        }}
      />
    ),
  };
}
