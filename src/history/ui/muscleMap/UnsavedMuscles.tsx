import { useI18n } from "../../../i18n/ui/I18nProvider";
import { UnsavedSettings, type UnsavedSettingsProps } from "../exerciseSettings/UnsavedSettings";

/** The changes to exercises' muscles that were not saved, until each is dismissed (D11, D12 e). */
export function UnsavedMuscles(props: UnsavedSettingsProps) {
  const { t } = useI18n();
  return (
    <UnsavedSettings
      {...props}
      texts={{
        unsaved: (name) => t.musclesUnsaved(name),
        dismiss: (name) => t.dismissMusclesUnsaved(name),
        dismissOthers: t.dismissMusclesUnsavedOthers,
      }}
    />
  );
}
