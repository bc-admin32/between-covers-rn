import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiGet } from './api';
import { resetReplies } from './repliesSwitch';

// The last /lounge/resolve result, kept in memory and on the phone so the
// Lounge / Pillow Talk opens with content right away and refreshes in the
// background. The PlayRoom home starts the fetch when it opens
// (prefetchLounge), so the Lounge usually finds a fresh copy on its way.
//
// Per account: sign-out and a guest signing in call resetLoungeCache().
// AsyncStorage, not SecureStore: it's large and not secret.

const STORAGE_KEY = 'bc_lounge_cache_v1';

// Only the field this module merges is typed; screens cast to their own type.
type Snapshot = { loungeTermsAcceptedAt?: string | null } & Record<string, unknown>;

let memory: Snapshot | null = null;
let inFlight: Promise<Snapshot | null> | null = null;
// Bumped by reset, so a read or fetch started before sign-out can't restore
// the previous account's Lounge.
let generation = 0;

function save(d: Snapshot): void {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(d)).catch(() => {});
}

// The copy in memory, if any (synchronous, for a screen's first render).
export function peekLounge<T>(): T | null {
  return memory as T | null;
}

// The copy saved on the phone, or null (none, unreadable, or reset since).
export async function readSavedLounge<T>(): Promise<T | null> {
  const gen = generation;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw || gen !== generation) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// Fetches /lounge/resolve, keeps and saves it, and resolves with it. Calls made
// while one is running share it. Resolves null when the account changed while
// it was in flight (the result is dropped). Rejects on a network/API error.
export function requestLounge<T>(): Promise<T | null> {
  if (!inFlight) {
    const gen = generation;
    const p: Promise<Snapshot | null> = apiGet<Snapshot>('/lounge/resolve')
      .then((res) => {
        if (gen !== generation) return null;
        // Keep a terms acceptance made while this request was in flight.
        const acceptedAt = res.loungeTermsAcceptedAt ?? memory?.loungeTermsAcceptedAt ?? null;
        memory = { ...res, loungeTermsAcceptedAt: acceptedAt };
        save(memory);
        return memory;
      })
      .finally(() => { if (inFlight === p) inFlight = null; });
    inFlight = p;
  }
  return inFlight as Promise<T | null>;
}

// Starts a fetch without waiting for it (the PlayRoom home, on open).
export function prefetchLounge(): void {
  requestLounge().catch(() => {});
}

// Records the reader's terms acceptance in the kept copy (memory and phone),
// so the terms sheet doesn't come back before the next refresh.
export function setLoungeTermsAccepted(acceptedAt: string): void {
  if (!memory) return;
  memory = { ...memory, loungeTermsAcceptedAt: acceptedAt };
  save(memory);
}

// Drops the copy in memory and on the phone (sign-out, guest → signed in).
export function resetLoungeCache(): void {
  resetReplies();
  generation += 1;
  memory = null;
  inFlight = null;
  AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}
