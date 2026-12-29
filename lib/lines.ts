import { apiGet, apiPost, ApiError } from './api';
import {
  normalizeLines, normalizeNote, normalizeNotesPage,
  type Lines, type LinesNote, type LinesNotesPage, type LinesTab, type TapOutReason,
} from './linesModel';

export * from './linesModel';

// Between the Lines: chapter-by-chapter notes on the Book of the Month.
// Every call the screens make is here.

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ SAMPLE DATA SWITCH. true shows made-up data (lib/linesSample.ts) and      │
// │ calls no server. Keep it false in commits. It only works in development   │
// │ builds: __DEV__ is false in store builds and updates.                     │
// └──────────────────────────────────────────────────────────────────────────┘
export const USE_SAMPLE_LINES = false;

const sample: typeof import('./linesSample') | null =
  __DEV__ && USE_SAMPLE_LINES ? require('./linesSample') : null;
export const LINES_SAMPLE_ON = sample !== null;

// ── Errors ─────────────────────────────────────────────────────────────────
// 403 alone isn't enough: API Gateway also answers 403 for a missing route.

// off: switched off or not set up. changed: the note changed since it loaded.
export type LinesErrorKind = 'locked' | 'suspended' | 'signedOut' | 'off' | 'changed' | 'tryAgain';

export function linesErrorKind(err: unknown): LinesErrorKind {
  if (!(err instanceof ApiError)) return 'tryAgain';
  const code = err.body?.code;
  if (code === 'CHAPTER_LOCKED') return 'locked';
  if (code === 'SUSPENDED') return 'suspended';
  if (code === 'NOT_AVAILABLE') return 'off';
  if (err.status === 409) return 'changed';
  return err.status === 401 ? 'signedOut' : 'tryAgain';
}

// ── Reading ────────────────────────────────────────────────────────────────

// Guests get the /guest mirror (lib/api.ts): the same shape, all locked.
export async function getLines(workId: string): Promise<Lines> {
  return normalizeLines(await (sample ? sample.getLines(workId) : apiGet(`/lines?workId=${encodeURIComponent(workId)}`)));
}

export async function getNotes(
  workId: string, chapterId: string, tab: LinesTab, lastKey: string | null,
): Promise<LinesNotesPage> {
  if (sample) return normalizeNotesPage(await sample.getNotes(chapterId, tab, lastKey));
  return normalizeNotesPage(await apiGet(
    `/lines/notes?workId=${encodeURIComponent(workId)}&chapterId=${encodeURIComponent(chapterId)}&tab=${tab}` +
    (lastKey ? `&lastKey=${encodeURIComponent(lastKey)}` : ''),
  ));
}

// ── Her place and Tapped Out (both answer with GET /lines) ──────────────────

export async function setProgress(workId: string, chapterId: string | null): Promise<Lines> {
  return normalizeLines(await (sample
    ? sample.setProgress(workId, chapterId)
    : apiPost('/lines/progress', { workId, chapterId })));
}

// Screening refused the text; nothing was saved.
export type Rejected = { kind: 'rejected'; message: string };
const REJECTED_FALLBACK = "This doesn't fit our Community Guidelines. Please change it and try again.";

function rejection(res: unknown): Rejected | null {
  const r = res as { result?: unknown; message?: unknown } | null | undefined;
  if (r?.result !== 'rejected_violation') return null;
  return { kind: 'rejected', message: typeof r.message === 'string' && r.message ? r.message : REJECTED_FALLBACK };
}

export async function tapOut(
  workId: string, input: { chapterId: string; reason: TapOutReason; note: string | null },
): Promise<{ kind: 'done'; lines: Lines } | Rejected> {
  const res = await (sample ? sample.tapOut(workId, input) : apiPost('/lines/tap-out', { workId, ...input }));
  return rejection(res) ?? { kind: 'done', lines: normalizeLines(res) };
}

export async function undoTapOut(workId: string): Promise<Lines> {
  return normalizeLines(await (sample ? sample.undoTapOut(workId) : apiPost('/lines/tap-out', { workId, undo: true })));
}

// ── Notes ──────────────────────────────────────────────────────────────────

export type NoteSaved = { kind: 'saved'; note: LinesNote };

function savedNote(res: unknown): NoteSaved | Rejected {
  const rejected = rejection(res);
  if (rejected) return rejected;
  const note = normalizeNote((res as { note?: unknown } | null | undefined)?.note);
  if (!note) throw new Error('Between the Lines: no note in the response');
  return { kind: 'saved', note };
}

export async function publishNote(
  workId: string, chapterId: string, body: string, isPrivate: boolean,
): Promise<NoteSaved | Rejected> {
  return savedNote(await (sample
    ? sample.publishNote(chapterId, body, isPrivate)
    : apiPost('/lines/notes', { workId, chapterId, body, private: isPrivate })));
}

type NoteRef = Pick<LinesNote, 'noteId' | 'chapterId'>;

function noteAction(workId: string, note: NoteRef, action: string, extra: Record<string, unknown> = {}): Promise<unknown> {
  if (sample) return sample.noteAction(note.noteId, action, extra);
  return apiPost('/lines/notes/action', { workId, chapterId: note.chapterId, noteId: note.noteId, action, ...extra });
}

export async function editNote(workId: string, note: NoteRef, body: string): Promise<NoteSaved | Rejected> {
  return savedNote(await noteAction(workId, note, 'edit', { body }));
}

export async function reactToNote(workId: string, note: NoteRef, emoji: string): Promise<LinesNote | null> {
  const res = (await noteAction(workId, note, 'react', { emoji })) as { note?: unknown } | undefined;
  return normalizeNote(res?.note);
}

export async function deleteNote(workId: string, note: NoteRef): Promise<void> {
  await noteAction(workId, note, 'delete');
}

export async function hideNote(workId: string, note: NoteRef): Promise<void> {
  await noteAction(workId, note, 'hide');
}

export async function reportNote(workId: string, note: NoteRef, reason: string, details: string | null): Promise<void> {
  await noteAction(workId, note, 'report', { reason, note: details });
}

// The Lounge's block: it covers the Lounge and these notes.
export async function blockMember(userId: string): Promise<void> {
  if (sample) return sample.blockMember(userId);
  await apiPost('/lounge/block-user', { blockedUserId: userId, action: 'block' });
}
