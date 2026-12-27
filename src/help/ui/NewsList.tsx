import type { MouseEvent } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { HelpTopic } from "../domain/helpTopic";
import { listedNews, type NewsEntry } from "../domain/news";
import styles from "./HelpLists.module.css";

interface NewsListProps {
  entries: readonly NewsEntry[];
  /** 2 on a screen of its own, 3 inside the sheet, under its title. */
  headingLevel: 2 | 3;
  /** Opens the entry's topic help, from its How it works. */
  onOpen: (topic: HelpTopic) => (event: MouseEvent<HTMLElement>) => void;
}

/**
 * What's new entries (D4), as the one-time sheet and Profile's list show them: each one is its
 * topic's title and summary from the help catalogue (D1), and How it works opens its help. A topic
 * with several entries is listed once.
 */
export function NewsList({ entries, headingLevel, onOpen }: NewsListProps) {
  const { t } = useI18n();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <ul className={styles.list}>
      {listedNews(entries).map(({ id, topic }) => {
        const { title, summary } = t.help.topics[topic];
        return (
          <li key={id} className={styles.entry}>
            <Heading className={styles.entryTitle}>{title}</Heading>
            <p className={styles.summary}>{summary}</p>
            <button
              type="button"
              className={styles.howItWorks}
              aria-label={t.help.howItWorksOf(title)}
              aria-haspopup="dialog"
              onClick={onOpen(topic)}
            >
              {t.help.howItWorks}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
