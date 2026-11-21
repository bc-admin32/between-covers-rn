import { Platform } from 'react-native';
import { isAgeSignalSupported, requestAgeSignal, type AgeSignal } from '../modules/age-signal';

export type { AgeSignal };

// Which store answered, for the Users record (lib/ageCheck.ts).
export type AgeSignalSource = 'apple' | 'google_play';

// The store's 18+ signal, one call for every platform:
//   iOS 26+:          Apple's Declared Age Range sheet
//   Google Play:      Play Age Signals prompt
//   Amazon / older iOS / a binary without the module: not supported
// 'unknown' covers everything that isn't a clear answer (declined, not
// shared, unsupported region, error, timeout); the caller then falls back to
// our own 18+ question. Never throws. Never sent to analytics.

// A native call that never settles must not leave the gate spinning. Long,
// because Apple's sheet / Play's prompt can be on screen meanwhile.
const SIGNAL_TIMEOUT_MS = 150_000;

export function ageSignalSource(): AgeSignalSource | null {
  if (Platform.OS === 'ios') return 'apple';
  if (Platform.OS === 'android') return 'google_play';
  return null;
}

// Whether this device can ask the store at all (no prompt shown).
export function canRequestAgeSignal(): boolean {
  return ageSignalSource() !== null && isAgeSignalSupported();
}

export async function getAgeSignal(): Promise<AgeSignal> {
  if (!canRequestAgeSignal()) return 'unknown';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AgeSignal>((resolve) => {
    timer = setTimeout(() => resolve('unknown'), SIGNAL_TIMEOUT_MS);
  });
  try {
    return await Promise.race([requestAgeSignal(), timeout]);
  } catch {
    return 'unknown';
  } finally {
    if (timer) clearTimeout(timer);
  }
}
