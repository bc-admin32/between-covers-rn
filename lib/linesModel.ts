// Between the Lines: the shapes the API returns and the rules the screens
// share. No React Native imports, so this can be tested on its own
// (lib/__tests__/linesModel.test.mjs). The calls are in lib/lines.ts.
//
// The server decides what is locked. A locked chapter arrives as a label and
// a count only; its notes answer 403 CHAPTER_LOCKED.

export type LinesBook = { workId: string; title: string; author: string; coverUrl: string | null };
export type LinesChapter = { id: string; label: string; locked: boolean; noteCount: number };

// The whole-book discussion after the last chapter. Not a chapter: it can't be
// her place or where she tapped out, but its notes work the same way.
export const FINAL_WORD_ID = 'final';

export const TAP_OUT_REASONS = [
  { value: 'UNLIKABLE_CHARACTERS', label: 'Unlikable characters' },
  { value: 'TOO_SLOW', label: 'Too slow' },
  { value: 'NO_CHEMISTRY', label: 'No chemistry' },
  { value: 'NOT_MY_TROPE', label: 'Not my trope' },
  { value: 'WRONG_MOOD', label: 'Wrong mood' },
  { value: 'TOO_SPICY', label: 'Too spicy' },
  { value: 'NOT_SPICY_ENOUGH', label: 'Not spicy enough' },
  { value: 'OTHER', label: 'Something else' },
] as const;
export type TapOutReason = (typeof TAP_OUT_REASONS)[number]['value'];

export type TappedOut = { chapterId: string; reason: TapOutReason; note: string | null };

// The feature is on and set up for this book.
export type LinesOn = {
  enabled: true;
  book: LinesBook;
  chapters: LinesChapter[];
  // Opens when the last chapter is finished, locks if she taps out.
  finalWord: LinesChapter | null;
  // The last chapter the reader finished; null = none yet (and for guests).
  progress: { chapterId: string } | null;
  tappedOut: TappedOut | null;
};
export type Lines = LinesOn | { enabled: false };

export type LinesTab = 'everyone' | 'mine' | 'iris';
export type LinesReaction = { emoji: string; count: number; reactedByMe: boolean };
export type LinesNoteKind = 'community' | 'private' | 'iris' | 'tappedOut';
export type LinesNote = {
  noteId: string;
  chapterId: string;
  kind: LinesNoteKind;
  userId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  body: string | null;
  // Tapped Out notes only.
  reason: TapOutReason | null;
  reactions: LinesReaction[];
  createdAt: string;
  editedAt: string | null;
  isOwn: boolean;
  canEdit: boolean;
};
export type LinesNotesPage = { notes: LinesNote[]; nextKey: string | null };

export const NOTE_MAX = 1000;
// Moving ahead by more than this many chapters asks first (spoilers).
export const JUMP_LIMIT = 3;

// ── Reading what the server sent ───────────────────────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);

function toChapter(c: unknown): LinesChapter | null {
  if (!isObject(c)) return null;
  const id = text(c.id);
  const label = text(c.label);
  // Locked unless the server says otherwise.
  return id && label ? { id, label, locked: c.locked !== false, noteCount: count(c.noteCount) } : null;
}

// Anything that isn't a complete, switched-on answer counts as off, so a half
// set up book shows nothing.
export function normalizeLines(raw: unknown): Lines {
  if (!isObject(raw) || raw.enabled !== true || !isObject(raw.book) || !Array.isArray(raw.chapters)) {
    return { enabled: false };
  }
  const workId = text(raw.book.workId);
  const title = text(raw.book.title);
  const chapters = raw.chapters.map(toChapter).filter((c): c is LinesChapter => !!c);
  if (!workId || !title || chapters.length === 0) return { enabled: false };
  const progressId = isObject(raw.progress) ? text(raw.progress.chapterId) : null;
  const tapped = isObject(raw.tappedOut) ? raw.tappedOut : null;
  const tappedId = tapped ? text(tapped.chapterId) : null;
  return {
    enabled: true,
    book: { workId, title, author: text(raw.book.author) ?? '', coverUrl: text(raw.book.coverUrl) },
    chapters,
    finalWord: toChapter(raw.finalWord),
    progress: progressId ? { chapterId: progressId } : null,
    tappedOut: tapped && tappedId ? { chapterId: tappedId, reason: toReason(tapped.reason) ?? 'OTHER', note: text(tapped.note) } : null,
  };
}

function toReason(v: unknown): TapOutReason | null {
  return TAP_OUT_REASONS.find((r) => r.value === v)?.value ?? null;
}

const KINDS: readonly string[] = ['community', 'private', 'iris', 'tappedOut'];

export function normalizeNote(raw: unknown): LinesNote | null {
  if (!isObject(raw)) return null;
  const noteId = text(raw.noteId);
  if (!noteId || !KINDS.includes(raw.kind as string)) return null;
  const kind = raw.kind as LinesNoteKind;
  return {
    noteId,
    chapterId: text(raw.chapterId) ?? '',
    kind,
    userId: text(raw.userId),
    displayName: text(raw.displayName),
    avatarUrl: text(raw.avatarUrl),
    body: text(raw.body),
    reason: kind === 'tappedOut' ? toReason(raw.reason) ?? 'OTHER' : null,
    reactions: (Array.isArray(raw.reactions) ? raw.reactions : []).filter(isObject).flatMap((r): LinesReaction[] => {
      const emoji = text(r.emoji);
      const n = count(r.count);
      return emoji && n > 0 ? [{ emoji, count: n, reactedByMe: r.reactedByMe === true }] : [];
    }),
    createdAt: text(raw.createdAt) ?? '',
    editedAt: text(raw.editedAt),
    isOwn: raw.isOwn === true,
    canEdit: raw.canEdit === true,
  };
}

export function normalizeNotesPage(raw: unknown): LinesNotesPage {
  const r = isObject(raw) ? raw : {};
  const notes = (Array.isArray(r.notes) ? r.notes : []).map(normalizeNote).filter((n): n is LinesNote => !!n);
  return { notes, nextKey: text(r.nextKey) };
}

// ── Rules ──────────────────────────────────────────────────────────────────

export function chapterLabel(chapters: readonly LinesChapter[], id: string | null | undefined): string | null {
  return chapters.find((c) => c.id === id)?.label ?? null;
}

// The label inside a sentence: "You've finished the Prologue." The chapter
// list and pickers show the label as it is.
export function chapterInSentence(label: string): string {
  return /^(prologue|epilogue)$/i.test(label.trim()) ? `the ${label.trim()}` : label;
}

// How many chapters setting her place to targetId would open beyond what is
// open now. Zero or less: nothing new opens.
export function chaptersAhead(chapters: readonly LinesChapter[], targetId: string): number {
  const target = chapters.findIndex((c) => c.id === targetId);
  if (target < 0) return 0;
  let lastOpen = -1;
  chapters.forEach((c, i) => { if (!c.locked) lastOpen = i; });
  return target - lastOpen;
}

export function asksBeforeJump(chapters: readonly LinesChapter[], targetId: string): boolean {
  return chaptersAhead(chapters, targetId) > JUMP_LIMIT;
}

// The line under a chapter's name. Locked chapters only ever say how many
// reactions are waiting, and nothing at zero.
export function chapterCountLine(c: LinesChapter): string | null {
  if (c.locked) return c.noteCount > 0 ? `${c.noteCount} ${c.noteCount === 1 ? 'reaction' : 'reactions'} waiting` : null;
  if (c.noteCount === 0) return 'Be the first to share';
  return `${c.noteCount} ${c.noteCount === 1 ? 'note' : 'notes'}`;
}

export function reasonLabel(reason: TapOutReason | null): string {
  return TAP_OUT_REASONS.find((r) => r.value === reason)?.label ?? 'Something else';
}

// The reaction row right after a tap, until the server answers.
export function toggleReaction(reactions: readonly LinesReaction[], emoji: string): LinesReaction[] {
  const existing = reactions.find((r) => r.emoji === emoji);
  if (!existing) return [...reactions, { emoji, count: 1, reactedByMe: true }];
  return reactions
    .map((r) => (r.emoji === emoji
      ? { ...r, count: r.count + (r.reactedByMe ? -1 : 1), reactedByMe: !r.reactedByMe }
      : r))
    .filter((r) => r.count > 0);
}

// Her new note in a list the server sends newest first. Iris's notes lead
// Everyone, so it goes just after them.
export function addNewNote(notes: readonly LinesNote[], note: LinesNote): LinesNote[] {
  const rest = notes.filter((n) => n.noteId !== note.noteId);
  const at = rest.findIndex((n) => n.kind !== 'iris');
  return at < 0 ? [...rest, note] : [...rest.slice(0, at), note, ...rest.slice(at)];
}

export function mergeNotes(prev: readonly LinesNote[], incoming: readonly LinesNote[]): LinesNote[] {
  const seen = new Set(prev.map((n) => n.noteId));
  return [...prev, ...incoming.filter((n) => !seen.has(n.noteId))];
}
