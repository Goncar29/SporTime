import {
  runsInstalled,
  type InstalledEnvironment,
} from "../../install/infrastructure/browserInstall";
import type { Device } from "../domain/feedback";

/** Written by the build (vite.config.ts): the date and short id of the commit it comes from. */
declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;

interface DeviceEnvironment extends InstalledEnvironment {
  screen: { width: number; height: number };
  devicePixelRatio: number;
}

/** The device as it is now: a phone may have been turned since the app started. */
export function readBrowserDevice(env: DeviceEnvironment = window): Device {
  const { width, height } = env.screen;
  return {
    version: APP_VERSION,
    browser: env.navigator.userAgent,
    screen: { width, height, scale: env.devicePixelRatio },
    installed: runsInstalled(env),
  };
}
