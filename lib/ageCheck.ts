import * as SecureStore from 'expo-secure-store';
import { apiPost, hasSession } from './api';
import { readIdToken, tokenSubject } from './auth';
import { confirmAge, isAgeConfirmed } from './guest';
import { ageSignalSource, canRequestAgeSignal, getAgeSignal, type AgeSignal } from './ageSignal';

// The 18+ check (AB 1043): the store's age signal first, our own question as
// the fallback. Kept on the device and, for members, recorded on the Users
// record via POST /profile/age-check. Only the result and where it came
// from are stored or sent; never an age, a range or a date, and nothing goes
// to analytics.
//
//   bc_age_check          { result, source } — the outcome on this install
//   bc_age_store_checked  'true' once the store has answered on this install
//                         (any answer). Existing installs that passed the old
//                         question run the store check once after updating.
//   bc_age_check_sent     `${sub}|${result}|${source}` last recorded, so it's
//                         re-sent for another account or a changed outcome
//   bc_age_confirmed      (lib/guest.ts) set for any adult outcome

// The required box on the policy acceptance screen. The exact text is sent with
// the acceptance; the server adds the date, time and policy version.
export const AGE_STATEMENT =
  "I confirm I'm 18 or older. I understand my account will be closed if that isn't true.";

export type AgeCheckResult = 'adult' | 'minor';
export type AgeCheckSource = 'apple' | 'google_play' | 'self_attested';
export type AgeCheck = { result: AgeCheckResult; source: AgeCheckSource };

const CHECK_KEY = 'bc_age_check';
const STORE_CHECKED_KEY = 'bc_age_store_checked';
const SENT_KEY = 'bc_age_check_sent';

export async function getAgeCheck(): Promise<AgeCheck | null> {
  try {
    const raw = await SecureStore.getItemAsync(CHECK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if ((parsed?.result === 'adult' || parsed?.result === 'minor') && typeof parsed?.source === 'string') {
      return parsed as AgeCheck;
    }
  } catch {}
  return null;
}

async function saveAgeCheck(check: AgeCheck): Promise<void> {
  await SecureStore.setItemAsync(CHECK_KEY, JSON.stringify(check)).catch(() => {});
}

// Blocked on this install: a minor outcome (store or self-declared), or the
// backend's recorded minor for this account. Relaunching doesn't clear it.
export async function isAgeBlocked(): Promise<boolean> {
  return (await getAgeCheck())?.result === 'minor';
}

// The store check still has to run here: the device can ask and hasn't had
// an answer on this install yet.
export async function needsStoreCheck(): Promise<boolean> {
  if (!canRequestAgeSignal()) return false;
  return (await SecureStore.getItemAsync(STORE_CHECKED_KEY).catch(() => null)) !== 'true';
}

// Ask the store (shows Apple's sheet / Play's prompt). adult → confirmed, no
// question needed; minor → blocked; unknown → the caller asks our question
// (or, for an install that already answered it, carries on).
export async function runStoreCheck(): Promise<AgeSignal> {
  const signal = await getAgeSignal();
  const source = ageSignalSource();
  if (signal !== 'unknown' && source) {
    await saveAgeCheck({ result: signal, source });
    if (signal === 'adult') await confirmAge().catch(() => {});
  }
  // Marked after the answer, so a prompt interrupted by killing the app is
  // shown again next launch.
  await SecureStore.setItemAsync(STORE_CHECKED_KEY, 'true').catch(() => {});
  return signal;
}

// Our own 18+ question. A self-attested adult never replaces a minor
// outcome (same rule as the backend).
export async function recordSelfAttested(result: AgeCheckResult): Promise<void> {
  if (result === 'adult' && (await isAgeBlocked())) return;
  await saveAgeCheck({ result, source: 'self_attested' });
  if (result === 'adult') await confirmAge();
}

// Whether an in-app screen has to wait for the age gate: this install is
// blocked, or a guest hasn't answered the question. Members confirm on the
// policy acceptance screen instead.
export async function needsAgeGate(): Promise<boolean> {
  if (await isAgeBlocked()) return true;
  if (await isAgeConfirmed()) return false;
  return !(await hasSession().catch(() => false));
}

// Where launch should go for `target`: blocked installs to the block screen,
// installs that still need the store check through the gate (which then
// continues to `target`), everyone else straight to `target`.
export async function routeThroughAgeGate(target: string): Promise<string> {
  if (target.startsWith('/(auth)/age-gate')) return target;
  if (await isAgeBlocked()) return '/(auth)/age-gate';
  if (await needsStoreCheck()) return `/(auth)/age-gate?next=${encodeURIComponent(target)}`;
  return target;
}

// Records the outcome on the member's Users record, once per account and
// outcome. Installs that passed the question before this existed count as a
// self-attested adult. Resolves the backend's ageCheckResult when it says
// 'minor' (e.g. recorded from another device): that's saved here too, so this
// install is blocked from now on. Never throws.
export async function syncAgeCheck(): Promise<'minor' | null> {
  try {
    if (!(await hasSession())) return null;
    let check = await getAgeCheck();
    if (!check && (await isAgeConfirmed())) check = { result: 'adult', source: 'self_attested' };
    if (!check) return null;

    const token = await readIdToken();
    const sub = token ? tokenSubject(token) : null;
    if (!sub) return null;
    const marker = `${sub}|${check.result}|${check.source}`;
    if ((await SecureStore.getItemAsync(SENT_KEY).catch(() => null)) === marker) return null;

    const res = await apiPost<{ recorded?: boolean; ageCheckResult?: string }>(
      '/profile/age-check',
      { result: check.result, source: check.source },
    );
    await SecureStore.setItemAsync(SENT_KEY, marker).catch(() => {});

    if (res?.ageCheckResult === 'minor' && check.result !== 'minor') {
      // Block this install too. The local record is only the block (the
      // backend already holds the real record), so mark it as sent: it must
      // not go back up as a new outcome.
      const blocked: AgeCheck = { result: 'minor', source: check.source };
      await saveAgeCheck(blocked);
      await SecureStore.setItemAsync(SENT_KEY, `${sub}|${blocked.result}|${blocked.source}`).catch(() => {});
      return 'minor';
    }
    return null;
  } catch {
    return null;
  }
}
