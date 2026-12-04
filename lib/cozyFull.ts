import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiGet } from './api';
import { setMonthThemes } from './cozyLayout';

// The last /cozy/home?view=full result, kept in memory and on the phone so
// Watch Me opens with its titles right away and refreshes in the background.
// The PlayRoom home starts the fetch when it opens (prefetchCozyFull), so the
// tile page usually finds a fresh copy already on its way.
//
// Per account: sign-out and a guest signing in call resetCozyFullCache().
// AsyncStorage, not SecureStore: the payload is large and not secret.

const STORAGE_KEY = 'bc_cozy_full_v1';

let memory: any | null = null;
let inFlight: Promise<any> | null = null;
// Bumped by reset, so a fetch started before sign-out can't store its result.
let generation = 0;

// The copy in memory, if any (synchronous, for a screen's first render).
export function peekCozyFull(): any | null {
  return memory;
}

// The copy in memory, else the one saved on the phone. Null when there's none.
export async function loadCachedCozyFull(): Promise<any | null> {
  if (memory) return memory;
  const gen = generation;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw || memory || gen !== generation) return memory;
    memory = JSON.parse(raw);
  } catch {}
  return memory;
}

// Fetches a fresh copy, saves it, and returns it. Calls made while one is
// running share it.
export function fetchCozyFull(): Promise<any> {
  if (!inFlight) {
    const gen = generation;
    inFlight = apiGet('/cozy/home?view=full')
      .then((res) => {
        if (gen === generation) {
          memory = res;
          setMonthThemes(res);
          AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(res)).catch(() => {});
        }
        return res;
      })
      .finally(() => { inFlight = null; });
  }
  return inFlight;
}

// Starts a fetch without waiting for it (the PlayRoom home, on open).
export function prefetchCozyFull(): void {
  fetchCozyFull().catch(() => {});
}

// Drops the copy in memory and on the phone (sign-out, guest → signed in).
export async function resetCozyFullCache(): Promise<void> {
  generation += 1;
  memory = null;
  inFlight = null;
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}
