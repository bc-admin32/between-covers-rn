import { ApiError, hasSession } from './api';
import { FINAL_WORD_ID, TAP_OUT_REASONS, toggleReaction, type LinesNote, type LinesTab, type TapOutReason } from './linesModel';

// Made-up data for Between the Lines, used only when USE_SAMPLE_LINES
// (lib/lines.ts) is true in a development build. Kept in memory: a reload
// starts over. It answers the way the server will, locks included.
//
// To see each state:
//   guest       sign out of the app
//   suspended   SCENARIO = 'suspended'
//   off         SCENARIO = 'off'      (the entry rows disappear)
//   load error  SCENARIO = 'error', or open Chapter 4
//   empty       open Chapter 3
//   paging      open Chapter 2
//   refused     write a note containing "refuse"
//   try again   write a note containing "busy" (the 503)
const SCENARIO: 'normal' | 'suspended' | 'off' | 'error' = 'normal';

const PAGE = 30;
const DELAY_MS = 450;
const EDIT_WINDOW_MS = 30 * 60 * 1000;
const ME = 'sample-me';

const chapters = [
  { id: 'c-prologue', label: 'Prologue' },
  ...Array.from({ length: 32 }, (_, i) => ({ id: `c-${i + 1}`, label: `Chapter ${i + 1}` })),
  { id: 'c-epilogue', label: 'Epilogue' },
];
const indexOf = (id: string | null) => chapters.findIndex((c) => c.id === id);

let progressId: string | null = 'c-5';
let tapped: { chapterId: string; reason: TapOutReason; note: string | null } | null = null;
const finalLocked = () => !!tapped || indexOf(progressId) !== chapters.length - 1;
// How far she's unlocked by tapping out.
const unlockedTo = () => Math.max(indexOf(progressId), indexOf(tapped?.chapterId ?? null));

const NAMES = ['Sample Reader A', 'Sample Reader B', 'Sample Reader C', 'Sample Reader D'];
const BODIES = [
  'I had to put the book down and walk around the kitchen after that last line.',
  'He is the worst and I would still answer the phone.',
  "Okay, the banter finally clicked for me here. I'm in.",
  'Not me rereading that one paragraph three times.',
];

type Stored = LinesNote;
let nextId = 1;

function make(chapterId: string, kind: LinesNote['kind'], over: Partial<Stored> = {}): Stored {
  const n = nextId++;
  return {
    noteId: `sample-${n}`, chapterId, kind,
    userId: `sample-user-${n % NAMES.length}`, displayName: NAMES[n % NAMES.length], avatarUrl: null,
    body: BODIES[n % BODIES.length], reason: null,
    reactions: n % 2 ? [{ emoji: '🔥', count: 3, reactedByMe: false }] : [],
    createdAt: new Date(Date.now() - n * 47 * 60 * 1000).toISOString(),
    editedAt: null, isOwn: false, canEdit: false, ...over,
  };
}

let notes: Stored[] = chapters.flatMap((c, i) => {
  if (c.id === 'c-3') return [];
  const community = Array.from({ length: c.id === 'c-2' ? 45 : (i % 6) + 1 }, () => make(c.id, 'community'));
  const iris = make(c.id, 'iris', {
    userId: 'IRIS', displayName: 'Iris', reactions: [],
    body: `A sample Iris chapter note for ${c.label}. The real ones are written or approved by the team.`,
  });
  const tapOutNote = i % 4 === 1
    ? [make(c.id, 'tappedOut', { reason: 'TOO_SLOW', body: 'Lovely writing, but I needed something to happen.' })]
    : [];
  return [...community, ...tapOutNote, iris];
});
notes.push(make(FINAL_WORD_ID, 'community', { body: 'Sample: that ending. I need a minute.' }));
notes.push(make('c-1', 'private', { userId: ME, displayName: 'You', isOwn: true, body: 'Sample private note: look up that song later.', reactions: [] }));

const wait = () => new Promise<void>((resolve) => setTimeout(resolve, DELAY_MS));
const fail = (status: number, body: Record<string, unknown>) => new ApiError(status, body, `Sample ${status}`);

async function begin(): Promise<void> {
  await wait();
  if (SCENARIO === ('suspended' as string)) throw fail(403, { code: 'SUSPENDED' });
  if (SCENARIO === ('error' as string)) throw fail(500, {});
}

function checkOpen(chapterId: string): void {
  if (chapterId === FINAL_WORD_ID) {
    if (finalLocked()) throw fail(403, { code: 'CHAPTER_LOCKED' });
    return;
  }
  const i = indexOf(chapterId);
  if (i < 0 || i > unlockedTo()) throw fail(403, { code: 'CHAPTER_LOCKED' });
}

function screen(body: string | null): { result: string; message: string } | null {
  if (/busy/i.test(body ?? '')) throw fail(503, {});
  return /refuse/i.test(body ?? '')
    ? { result: 'rejected_violation', message: "Sample: this doesn't fit our Community Guidelines. Please change it and try again." }
    : null;
}

const canEditNow = (n: Stored) => n.isOwn && Date.now() - Date.parse(n.createdAt) < EDIT_WINDOW_MS;
const view = (n: Stored): LinesNote => ({ ...n, canEdit: canEditNow(n) });

export async function getLines(workId: string): Promise<unknown> {
  await begin();
  if (SCENARIO === ('off' as string)) return { enabled: false };
  const guest = !(await hasSession());
  const open = guest ? -1 : unlockedTo();
  return {
    enabled: true,
    book: { workId, title: 'The Sample Book', author: 'Sample Author', coverUrl: null },
    chapters: chapters.map((c, i) => ({
      ...c, locked: i > open,
      noteCount: notes.filter((n) => n.chapterId === c.id && n.kind === 'community').length,
    })),
    finalWord: {
      id: FINAL_WORD_ID, label: 'The Final Word', locked: guest || finalLocked(),
      noteCount: notes.filter((n) => n.chapterId === FINAL_WORD_ID && n.kind === 'community').length,
    },
    progress: guest || !progressId ? null : { chapterId: progressId },
    tappedOut: guest ? null : tapped,
  };
}

export async function getNotes(chapterId: string, tab: LinesTab, lastKey: string | null): Promise<unknown> {
  await begin();
  checkOpen(chapterId);
  if (chapterId === 'c-4') throw fail(500, {});
  const kinds = { everyone: ['iris', 'community', 'tappedOut'], mine: ['private'], iris: ['iris'] }[tab];
  const list = notes
    .filter((n) => n.chapterId === chapterId && kinds.includes(n.kind))
    // Iris's first, then newest first.
    .sort((a, b) => Number(b.kind === 'iris') - Number(a.kind === 'iris') || b.createdAt.localeCompare(a.createdAt));
  const from = lastKey ? Number(lastKey) : 0;
  return { notes: list.slice(from, from + PAGE).map(view), nextKey: from + PAGE < list.length ? String(from + PAGE) : null };
}

export async function setProgress(workId: string, chapterId: string | null): Promise<unknown> {
  await begin();
  progressId = chapterId;
  return getLines(workId);
}

export async function tapOut(
  workId: string, input: { chapterId: string; reason: TapOutReason; note: string | null },
): Promise<unknown> {
  await begin();
  const refused = screen(input.note);
  if (refused) return refused;
  if (!TAP_OUT_REASONS.some((r) => r.value === input.reason)) throw fail(400, {});
  tapped = input;
  notes = notes.filter((n) => !(n.kind === 'tappedOut' && n.isOwn));
  notes.push(make(input.chapterId, 'tappedOut', {
    userId: ME, displayName: 'You', isOwn: true, reason: input.reason, body: input.note, reactions: [], createdAt: new Date().toISOString(),
  }));
  return getLines(workId);
}

export async function undoTapOut(workId: string): Promise<unknown> {
  await begin();
  tapped = null;
  notes = notes.filter((n) => !(n.kind === 'tappedOut' && n.isOwn));
  return getLines(workId);
}

export async function publishNote(chapterId: string, body: string, isPrivate: boolean): Promise<unknown> {
  await begin();
  checkOpen(chapterId);
  const refused = screen(body);
  if (refused) return refused;
  const note = make(chapterId, isPrivate ? 'private' : 'community', {
    userId: ME, displayName: 'You', isOwn: true, body, reactions: [], createdAt: new Date().toISOString(),
  });
  notes.push(note);
  return { result: 'published', note: view(note) };
}

export async function noteAction(noteId: string, action: string, extra: Record<string, unknown>): Promise<unknown> {
  await begin();
  const note = notes.find((n) => n.noteId === noteId);
  if (!note) throw fail(404, {});
  checkOpen(note.chapterId);
  const save = (next: Stored) => { notes = notes.map((n) => (n.noteId === noteId ? next : n)); return view(next); };
  switch (action) {
    case 'edit': {
      const refused = screen(String(extra.body));
      return refused ?? { result: 'updated', note: save({ ...note, body: String(extra.body), editedAt: new Date().toISOString() }) };
    }
    case 'react': {
      const reactions = toggleReaction(note.reactions, String(extra.emoji));
      const added = reactions.some((r) => r.emoji === extra.emoji && r.reactedByMe);
      return { result: added ? 'added' : 'removed', note: save({ ...note, reactions }) };
    }
    case 'delete':
      if (note.kind === 'tappedOut') tapped = null;
      // falls through
    case 'hide':
      notes = notes.filter((n) => n.noteId !== noteId);
      return { result: action === 'hide' ? 'hidden' : 'deleted' };
    default:
      return { result: 'reported' };
  }
}

export async function blockMember(userId: string): Promise<void> {
  await begin();
  notes = notes.filter((n) => n.userId !== userId);
}
