import { createContext, useContext, type ReactNode } from "react";
import type { HelpStore } from "../application/ports";
import { localStorageHelpStore } from "../infrastructure/localStorageHelpStore";

/** This device's localStorage unless a provider gives another store, as tests do. */
const HelpStoreContext = createContext<HelpStore>(localStorageHelpStore);

export function HelpStoreProvider({ store, children }: { store: HelpStore; children: ReactNode }) {
  return <HelpStoreContext.Provider value={store}>{children}</HelpStoreContext.Provider>;
}

export function useHelpStore(): HelpStore {
  return useContext(HelpStoreContext);
}
