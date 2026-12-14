import type { PlateSettings } from "../domain/plateSettings";

/** The bar and plates chosen per unit, kept on this device (D3). */
export interface PlateSettingsStore {
  get(): string | null;
  set(settings: PlateSettings): void;
}
