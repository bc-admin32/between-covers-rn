// Replies in The Confessional: the switch, the shapes and the pure rules.
// The calls are in lib/confessionReplies.ts.

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ THE SWITCH. false: the app is exactly as it was before replies. true: the  │
// │ new screens show for everyone who gets the build or update. Keep it false  │
// │ until replies are approved to go out.                                      │
// └──────────────────────────────────────────────────────────────────────────┘
export const REPLIES_ON: boolean = false;

// The server's key for each character, and its name.
export const CHARACTERS = {
  bear: 'Bear', fox: 'Fox', book: 'Book', rose: 'Rose', owl: 'Owl', bunny: 'Bunny',
  black_cat: 'Black Cat', hedgehog: 'Hedgehog', bookmark: 'Bookmark', quill: 'Quill',
  lantern: 'Lantern', reading_glasses: 'Reading Glasses', library_key: 'Library Key',
  teacup: 'Teacup', candle: 'Candle', blanket: 'Blanket', slippers: 'Slippers', cocoa: 'Cocoa',
  armchair: 'Armchair', love_letter: 'Love Letter', locket: 'Locket', moon: 'Moon',
  champagne: 'Champagne', cupcake: 'Cupcake',
} as const;
export type CharacterKey = keyof typeof CHARACTERS;

// Which confession: every call sends both.
export type TalkIds = { promptId: string; submissionSk: string };

export type TalkReaction = { emoji: string; count: number; reactedByMe: boolean };
// off: "Just venting", reactions only. ended: in Past Confessions, read-only.
export type ReplyState = 'off' | 'open' | 'closed' | 'ended';
export type Talk = {
  sk: string;
  promptId: string;
  threadId: string | null;
  content: string;
  kind: 'vent' | 'advice';
  createdAt: string;
  editedAt: string | null;
  isOwn: boolean;
  canEdit: boolean;
  canDelete: boolean;
  reactions: TalkReaction[];
  replyCount: number;
  replyState: ReplyState;
  movesToPastAt: string | null;
};

// How someone appears under one confession. `op` is whoever confessed. Only a
// `member` ever has a userId or a photo.
export type Who = {
  type: 'op' | 'character' | 'member';
  label: string;
  characterKey: string | null;
  userId: string | null;
  avatarUrl: string | null;
};
export type ReplyAs = 'name' | 'character';

export type TalkQuote = { kind: 'quote'; label: string; snippet: string } | { kind: 'deleted' } | { kind: 'hidden' };
export type TalkReply = {
  replyId: string;
  author: Who;
  body: string;
  createdAt: string;
  editedAt: string | null;
  replyTo: (TalkQuote & { replyId: string | null }) | null;
  reactions: TalkReaction[];
  isOwn: boolean;
  canEdit: boolean;
  canDelete: boolean;
};
export type TalkMe = {
  isOriginalPoster: boolean;
  // null: they still have to choose, with their first reply.
  identity: Who | null;
  canReply: boolean;
  canCloseReplies: boolean;
};

// ── Reading what the server sends ──────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);

function reactions(v: unknown): TalkReaction[] {
  return (Array.isArray(v) ? v : []).map(obj)
    .filter((r) => str(r.emoji) && count(r.count) > 0)
    .map((r) => ({ emoji: r.emoji as string, count: count(r.count), reactedByMe: r.reactedByMe === true }));
}

export function readTalk(v: unknown): Talk | null {
  const o = obj(v);
  const sk = str(o.sk);
  const promptId = str(o.promptId);
  if (!sk || !promptId) return null;
  const state = o.replyState;
  return {
    sk, promptId, threadId: str(o.threadId), content: str(o.content) ?? '',
    kind: o.kind === 'advice' ? 'advice' : 'vent',
    createdAt: str(o.createdAt) ?? '', editedAt: str(o.editedAt),
    isOwn: o.isOwn === true, canEdit: o.canEdit === true, canDelete: o.canDelete === true,
    reactions: reactions(o.reactions), replyCount: count(o.replyCount),
    // Anything unknown is treated as no replies.
    replyState: state === 'open' || state === 'closed' || state === 'ended' ? state : 'off',
    movesToPastAt: str(o.movesToPastAt),
  };
}

export function readWho(v: unknown): Who | null {
  const o = obj(v);
  if (o.type === 'op') return { type: 'op', label: str(o.label) ?? 'Original Poster', characterKey: null, userId: null, avatarUrl: null };
  if (o.type === 'character') {
    const characterKey = str(o.characterKey);
    return { type: 'character', label: str(o.label) ?? characterName(characterKey) ?? 'Anonymous', characterKey, userId: null, avatarUrl: null };
  }
  if (o.type === 'member') {
    return { type: 'member', label: str(o.label) ?? 'Member', characterKey: null, userId: str(o.userId), avatarUrl: str(o.avatarUrl) };
  }
  return null;
}

export function readReply(v: unknown): TalkReply | null {
  const o = obj(v);
  const replyId = str(o.replyId);
  const author = readWho(o.author);
  if (!replyId || !author) return null;
  const q = obj(o.replyTo);
  const quote: TalkQuote | null = !o.replyTo ? null
    : q.deleted ? { kind: 'deleted' }
    : q.hidden ? { kind: 'hidden' }
    : str(q.label) ? { kind: 'quote', label: q.label as string, snippet: str(q.snippet) ?? '' } : null;
  return {
    replyId, author, body: str(o.body) ?? '',
    createdAt: str(o.createdAt) ?? '', editedAt: str(o.editedAt),
    replyTo: quote && { ...quote, replyId: str(q.replyId) },
    reactions: reactions(o.reactions),
    isOwn: o.isOwn === true, canEdit: o.canEdit === true, canDelete: o.canDelete === true,
  };
}

export function readMe(v: unknown): TalkMe {
  const o = obj(v);
  return {
    isOriginalPoster: o.isOriginalPoster === true,
    identity: readWho(o.identity),
    canReply: o.canReply === true,
    canCloseReplies: o.canCloseReplies === true,
  };
}

export const readList = <T>(v: unknown, read: (x: unknown) => T | null): T[] =>
  (Array.isArray(v) ? v : []).map(read).filter((x): x is T => x !== null);

// Codes the screens act on. Others just show the server's message.
export type TalkCode = 'CHOOSE_IDENTITY' | 'REPLIES_CLOSED' | 'READ_ONLY' | 'NOT_AVAILABLE';
const CODES: readonly string[] = ['CHOOSE_IDENTITY', 'REPLIES_CLOSED', 'READ_ONLY', 'NOT_AVAILABLE'];
export function talkCode(body: unknown): TalkCode | null {
  const o = obj(body);
  const code = [o.code, o.error].find((c) => typeof c === 'string' && CODES.includes(c));
  return (code as TalkCode | undefined) ?? null;
}

// ── Rules ──────────────────────────────────────────────────────────────────

export const characterName = (key: string | null): string | null =>
  (key && Object.prototype.hasOwnProperty.call(CHARACTERS, key) ? CHARACTERS[key as CharacterKey] : null);

export const isPast = (t: Pick<Talk, 'replyState' | 'movesToPastAt'>, now = Date.now()): boolean =>
  t.replyState === 'ended' || (!!t.movesToPastAt && Date.parse(t.movesToPastAt) <= now);

export const replyCountText = (n: number): string => (n === 1 ? '1 reply' : `${n} replies`);

export function toggleTalkReaction(list: TalkReaction[], emoji: string): TalkReaction[] {
  if (!list.some((r) => r.emoji === emoji)) return [...list, { emoji, count: 1, reactedByMe: true }];
  return list
    .map((r) => (r.emoji === emoji ? { ...r, count: r.count + (r.reactedByMe ? -1 : 1), reactedByMe: !r.reactedByMe } : r))
    .filter((r) => r.count > 0);
}

// A reply taken off the page: gone, and no longer quoted by the others.
export function withoutReplies(list: TalkReply[], gone: (r: TalkReply) => boolean, why: 'deleted' | 'hidden'): TalkReply[] {
  const ids = new Set(list.filter(gone).map((r) => r.replyId));
  if (!ids.size) return list;
  return list.filter((r) => !ids.has(r.replyId)).map((r) => (
    r.replyTo?.kind === 'quote' && r.replyTo.replyId && ids.has(r.replyTo.replyId)
      ? { ...r, replyTo: { kind: why, replyId: r.replyTo.replyId } } : r
  ));
}

// The first page again (on coming back), without losing the later pages
// already loaded below it.
export function refreshFirstPage(shown: Talk[], first: Talk[], morePagesShown: boolean): Talk[] {
  if (!morePagesShown || !first.length) return first;
  const fresh = new Set(first.map((t) => t.sk));
  let after = -1;
  shown.forEach((t, i) => { if (fresh.has(t.sk)) after = i; });
  return after < 0 ? first : [...first, ...shown.slice(after + 1)];
}
