import { useI18n } from "../../../i18n/ui/I18nProvider";
import { UnsavedSettings, type UnsavedSettingsProps } from "../exerciseSettings/UnsavedSettings";

/** The changes to exercises' weight steps that were not saved, until each is dismissed (D8). */
export function UnsavedWeightSteps(props: UnsavedSettingsProps) {
  const { t } = useI18n();
  return (
    <UnsavedSettings
      {...props}
      texts={{
        unsaved: (name) => t.weightStepUnsaved(name),
        dismiss: (name) => t.dismissWeightStepUnsaved(name),
        dismissOthers: t.dismissWeightStepsUnsavedOthers,
      }}
    />
  );
}
