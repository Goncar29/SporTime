import screenStyles from "../../account/ui/AccountScreens.module.css";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { NEWS } from "../domain/news";
import { NewsList } from "./NewsList";
import { useTopicHelp } from "./useTopicHelp";

interface NewsScreenProps {
  onBack: () => void;
}

/** Profile → What's new (D4): every entry, newest first, at any time; it marks nothing seen. */
export function NewsScreen({ onBack }: NewsScreenProps) {
  const { t } = useI18n();
  const help = useTopicHelp();
  return (
    <main className={screenStyles.page}>
      <header className={screenStyles.header}>
        <h1 className={screenStyles.title}>{t.help.whatsNew}</h1>
        <button className={screenStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <NewsList entries={NEWS} headingLevel={2} onOpen={help.open} />
      {help.dialog}
    </main>
  );
}
