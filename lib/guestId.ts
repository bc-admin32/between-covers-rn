import * as SecureStore from 'expo-secure-store';

// Device-scoped guest ID, created once and never cleared (not in signout's
// key lists) so the backend can link a guest's events to the account they
// later sign up or sign in with, and remember per-guest state (the monthly
// greeting). SecureStore: on iOS it survives reinstall.
//
// Its own module so both lib/analytics (event batches) and lib/api (the
// X-BC-Guest-Id header) can use it; analytics already imports api.
const GUEST_ID_KEY = 'bc_guest_id';

let guestId: string | null = null;

function uuid(): string {
  // RFC4122 v4 — good enough, no native crypto dep needed
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Reads (or on first launch creates) the device guest ID. Never throws; if
// SecureStore fails the ID lives in memory for this process only.
export async function getGuestId(): Promise<string> {
  if (guestId) return guestId;
  let stored = await SecureStore.getItemAsync(GUEST_ID_KEY).catch(() => null);
  if (!stored) {
    stored = uuid();
    await SecureStore.setItemAsync(GUEST_ID_KEY, stored).catch(() => {});
  }
  guestId = stored;
  return stored;
}
