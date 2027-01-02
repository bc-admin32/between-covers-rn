import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { apiGet } from './api';

// THE SWITCH for replies in The Confessional is in AWS: the confession list
// answers repliesOn. Only `true` turns the new screens on. False, missing, a
// failed request or a slow one: the app is as it was before replies.

// null until the first answer since the app opened (or the account changed).
type State = { on: boolean | null; message: string | null };
let state: State = { on: null, message: null };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

// How long a screen waits to find out before it opens without replies.
const WAIT_MS = 5000;
let inFlight: Promise<void> | null = null;
// Bumped by anything newer than a request still on its way.
let generation = 0;

// Resolves once there is an answer, or none in time.
// keepOnFailure: on coming back to the app the phone is often not online yet;
// what's open stays until there is an answer.
export function checkReplies(keepOnFailure = false): Promise<void> {
  if (inFlight) return inFlight;
  const gen = generation;
  const answer = (on: boolean) => { if (gen === generation && on !== state.on) set({ ...state, on }); };
  let giveUp = () => {};
  const late = new Promise<void>((resolve) => { giveUp = resolve; });
  const slow = setTimeout(() => {
    // Given up on, though a late answer still counts; the next screen asks again.
    inFlight = null;
    if (!keepOnFailure || state.on === null) answer(false);
    giveUp();
  }, WAIT_MS);
  const p: Promise<void> = Promise.race([late, apiGet<{ repliesOn?: unknown }>('/lounge/confession/list?view=current')
    .then((res) => answer(res?.repliesOn === true))
    .catch(() => { if (!keepOnFailure || state.on === null) answer(false); })
    .finally(() => {
      clearTimeout(slow);
      if (inFlight === p) inFlight = null;
    })]);
  inFlight = p;
  return p;
}

// AWS refused something because replies are off (403 REPLIES_OFF). `message` is
// shown by the confessions page they go back to.
export function turnRepliesOff(message: string | null): void {
  generation += 1;
  inFlight = null;
  set({ on: false, message });
}

export const clearRepliesMessage = (): void => { if (state.message) set({ ...state, message: null }); };

// Another account: ask again, and drop what the last one was writing.
export function resetReplies(): void {
  generation += 1;
  inFlight = null;
  drafts.clear();
  set({ on: null, message: null });
}

export const repliesState = (): State => state;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

// For a screen: the state, asked again each time the screen or the app opens.
export function useReplies(): State {
  useFocusEffect(useCallback(() => {
    checkReplies();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkReplies(true); });
    return () => sub.remove();
  }, []));
  return useSyncExternalStore(subscribe, repliesState, repliesState);
}

// For a screen that only exists with replies: an earlier "off" isn't believed
// until it has been asked again (null meanwhile), since they may be on by now.
export function useRepliesScreen(): boolean | null {
  const { on } = useReplies();
  const [asked, setAsked] = useState(false);
  useFocusEffect(useCallback(() => { checkReplies().then(() => setAsked(true)); }, []));
  return on === false && !asked ? null : on;
}

// ── What someone was writing when replies were turned off ──────────────────
// Kept in memory only, and put back if they open that confession again once
// replies are on. Keys: the confession's sk, or replyId for an edit.
const drafts = new Map<string, string>();
export const draftFor = (key: string): string | null => drafts.get(key) ?? null;
export function keepDraft(key: string, text: string | null): void {
  if (text) drafts.set(key, text); else drafts.delete(key);
}
