import { useId } from "react";
import screenStyles from "../../account/ui/AccountScreens.module.css";
import { FeedbackSection } from "../../feedback/ui/FeedbackSection";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { HELP_TOPICS } from "../domain/helpTopic";
import styles from "./HelpLists.module.css";
import { useTopicHelp } from "./useTopicHelp";

interface GuideScreenProps {
  onBack: () => void;
}

/**
 * Profile → How to use (D5, S4): every help topic in the catalogue's order, the language too,
 * which has no "?" of its own. Each row, named by its title and described by its summary, opens
 * the topic's help. After them, feedback, for who did not find theirs (feedback D1).
 */
export function GuideScreen({ onBack }: GuideScreenProps) {
  const { t } = useI18n();
  const id = useId();
  const help = useTopicHelp();
  return (
    <main className={screenStyles.page}>
      <header className={screenStyles.header}>
        <h1 className={screenStyles.title}>{t.help.guide}</h1>
        <button className={screenStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <p className={styles.intro}>{t.help.guideIntro}</p>
      <ul className={styles.list}>
        {HELP_TOPICS.map((topic) => {
          const { title, summary } = t.help.topics[topic];
          return (
            <li key={topic}>
              <button
                type="button"
                className={styles.topic}
                aria-labelledby={`${id}-${topic}-title`}
                aria-describedby={`${id}-${topic}-summary`}
                aria-haspopup="dialog"
                onClick={help.open(topic)}
              >
                <span className={styles.topicText}>
                  <span id={`${id}-${topic}-title`} className={styles.topicTitle}>
                    {title}
                  </span>
                  <span id={`${id}-${topic}-summary`} className={styles.summary}>
                    {summary}
                  </span>
                </span>
                <svg
                  className={styles.chevron}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
      <FeedbackSection />
      {help.dialog}
    </main>
  );
}
