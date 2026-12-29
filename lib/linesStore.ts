import { useCallback, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  deleteNote, getLines, linesErrorKind, setProgress, tapOut, undoTapOut,
  type Lines, type LinesErrorKind, type LinesNote, type Rejected, type TapOutReason,
} from './lines';

// The reader's chapters and place, one copy per book, shared by the entry
// rows, the chapter list and the chapter screen so they never disagree.
// In memory only, dropped at sign-out.

type Kept = { lines: Lines | null; error: LinesErrorKind | null };
const EMPTY: Kept = { lines: null, error: null };

const kept = new Map<string, Kept>();
const listeners = new Set<() => void>();
// A load is dropped if something newer was applied after it started, so a
// slow one can't undo a place she has just set.
let ticket = 0;
const applied = new Map<string, number>();
let generation = 0;
// Books whose library status the server changed (tapping out or undoing).
const libraryChanged = new Set<string>();

function apply(workId: string, next: Kept, at: number): void {
  if (at < (applied.get(workId) ?? 0)) return;
  applied.set(workId, at);
  kept.set(workId, next);
  listeners.forEach((l) => l());
}

async function load(workId: string): Promise<void> {
  const at = ++ticket;
  const gen = generation;
  let next: Kept;
  try {
    next = { lines: await getLines(workId), error: null };
  } catch (err) {
    const error = linesErrorKind(err);
    next = error === 'off'
      ? { lines: { enabled: false }, error: null }
      : { lines: kept.get(workId)?.lines ?? null, error };
  }
  if (gen === generation) apply(workId, next, at);
}

function applySaved(workId: string, gen: number, lines: Lines): void {
  if (gen === generation) apply(workId, { lines, error: null }, ++ticket);
}

export async function savePlace(workId: string, chapterId: string | null): Promise<void> {
  const gen = generation;
  applySaved(workId, gen, await setProgress(workId, chapterId));
}

// Resolves with the refusal when screening turned her note down, else null.
export async function saveTapOut(
  workId: string, input: { chapterId: string; reason: TapOutReason; note: string | null },
): Promise<Rejected | null> {
  const gen = generation;
  const res = await tapOut(workId, input);
  if (res.kind === 'rejected') return res;
  libraryChanged.add(workId);
  applySaved(workId, gen, res.lines);
  return null;
}

export async function saveUndoTapOut(workId: string): Promise<void> {
  const gen = generation;
  const lines = await undoTapOut(workId);
  libraryChanged.add(workId);
  applySaved(workId, gen, lines);
}

// Deleting her Tapped Out note is the same as undoing it.
export async function deleteTapOutNote(workId: string, note: LinesNote): Promise<void> {
  await deleteNote(workId, note);
  libraryChanged.add(workId);
  await load(workId);
}

// Read again after a change made elsewhere (e.g. the feature was turned off).
export const reloadLines = load;

// True once after the book's library status changed here.
export function takeLibraryChange(workId: string): boolean {
  return libraryChanged.delete(workId);
}

export function resetLinesStore(): void {
  generation += 1;
  kept.clear();
  applied.clear();
  libraryChanged.clear();
  lastFocusLoad.clear();
  listeners.forEach((l) => l());
}

// Pillow Talk links here twice, and both links ask as the screen gains focus.
// One request is enough for the two of them.
const SAME_FOCUS_MS = 1000;
const lastFocusLoad = new Map<string, number>();

function loadOnFocus(workId: string): void {
  const now = Date.now();
  if (now - (lastFocusLoad.get(workId) ?? 0) < SAME_FOCUS_MS) return;
  lastFocusLoad.set(workId, now);
  load(workId);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Loads each time the screen gains focus. `error` is from the latest load;
// `lines` stays the last good answer.
export function useLines(workId: string): Kept & { refreshing: boolean; refresh: () => Promise<void> } {
  const state = useSyncExternalStore(subscribe, () => kept.get(workId) ?? EMPTY);
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => { if (workId) loadOnFocus(workId); }, [workId]));
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load(workId);
    setRefreshing(false);
  }, [workId]);
  return { ...state, refreshing, refresh };
}
