import { requireOptionalNativeModule } from 'expo-modules-core';

// The store's age signal: Apple's Declared Age Range (iOS 26+) or Google
// Play Age Signals (Google Play build). See README.md.
export type AgeSignal = 'adult' | 'minor' | 'unknown';

type AgeSignalNativeModule = {
  // False on the Amazon flavor and below iOS 26: nothing to ask.
  isSupported(): boolean;
  // Shows the store's prompt (Apple's sheet / Play's prompt) and resolves
  // 'adult' | 'minor' | 'unknown'. Never rejects for store-side outcomes.
  requestAgeSignal(): Promise<string>;
};

// Optional, not requireNativeModule: a binary built before this module
// existed (an older app version running a newer JS bundle) simply doesn't
// have it, and that must read as "unknown", not crash.
const Native = requireOptionalNativeModule<AgeSignalNativeModule>('AgeSignal');

export function isAgeSignalSupported(): boolean {
  try {
    return Native?.isSupported() ?? false;
  } catch {
    return false;
  }
}

export async function requestAgeSignal(): Promise<AgeSignal> {
  if (!Native) return 'unknown';
  try {
    const result = await Native.requestAgeSignal();
    return result === 'adult' || result === 'minor' ? result : 'unknown';
  } catch {
    return 'unknown';
  }
}
