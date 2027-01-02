// Replies in The Confessional: everything the screens need, in one place.
//
// ┌──────────────────────────────────────────────────────────────────────────┐
// │ THE SWITCH. Off: the app is exactly as it was. On: the new screens show,   │
// │ with the made-up data below, and nothing here calls a server. It only      │
// │ works in development builds (__DEV__ is false in store builds and          │
// │ updates). Keep it false in commits.                                        │
// └──────────────────────────────────────────────────────────────────────────┘
const USE_CONFESSION_REPLIES: boolean = false;
export const REPLIES_ON: boolean = __DEV__ && USE_CONFESSION_REPLIES;

// The names below are the app's own, not the server's. When the real calls
// arrive, only the functions under "Calls" change.

export const CHARACTERS = [
  'Bear', 'Fox', 'Book', 'Rose', 'Owl', 'Bunny', 'Black Cat', 'Hedgehog',
  'Bookmark', 'Quill', 'Lantern', 'Reading Glasses', 'Library Key', 'Teacup', 'Candle', 'Blanket',
  'Slippers', 'Cocoa', 'Armchair', 'Love Letter', 'Locket', 'Moon', 'Champagne', 'Cupcake',
] as const;
export type CharacterName = (typeof CHARACTERS)[number];

// How someone appears under one confession. `poster` is whoever confessed.
export type Who =
  | { kind: 'poster' }
  | { kind: 'name'; name: string; photoUrl: string | null }
  // round 2 and up is shown: "Bear 2".
  | { kind: 'character'; character: CharacterName; round: number };
export type WhoChoice = 'name' | 'character';

export type TalkReaction = { emoji: string; count: number; reactedByMe: boolean };
export type Talk = {
  id: string;
  text: string;
  createdAt: string;
  isMine: boolean;
  // false: "Just venting", reactions only.
  adviceWelcome: boolean;
  repliesOpen: boolean;
  replyCount: number;
  reactions: TalkReaction[];
  // In Past Confessions: read-only.
  past: boolean;
};
export type TalkReply = { id: string; who: Who; text: string; createdAt: string; isMine: boolean };
export type TalkThread = {
  talk: Talk;
  replies: TalkReply[];
  // How this member already appears here, or null before their first reply.
  me: Who | null;
  // The name they'd show if they choose their own.
  myName: string;
};

export function whoLabel(who: Who): string {
  if (who.kind === 'poster') return 'Original Poster';
  if (who.kind === 'name') return who.name;
  return who.round > 1 ? `${who.character} ${who.round}` : who.character;
}

export const replyCountText = (n: number): string => (n === 1 ? '1 reply' : `${n} replies`);

export function toggleTalkReaction(list: TalkReaction[], emoji: string): TalkReaction[] {
  if (!list.some((r) => r.emoji === emoji)) return [...list, { emoji, count: 1, reactedByMe: true }];
  return list
    .map((r) => (r.emoji === emoji ? { ...r, count: r.count + (r.reactedByMe ? -1 : 1), reactedByMe: !r.reactedByMe } : r))
    .filter((r) => r.count > 0);
}

// ── Made-up data ───────────────────────────────────────────────────────────
// In memory: a reload starts over.

const HOUR = 3600000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
const char = (character: CharacterName, round = 1): Who => ({ kind: 'character', character, round });
const named = (name: string): Who => ({ kind: 'name', name, photoUrl: null });
const POSTER: Who = { kind: 'poster' };

let nextId = 1;
const reply = (who: Who, hours: number, text: string, isMine = false): TalkReply =>
  ({ id: `r${nextId++}`, who, text, createdAt: ago(hours), isMine });

function thread(
  id: string, hours: number, text: string, replies: TalkReply[],
  t: Partial<Talk> = {}, me: Who | null = null,
): TalkThread {
  return {
    talk: {
      id, text, createdAt: ago(hours), isMine: false, adviceWelcome: true, repliesOpen: true,
      replyCount: replies.length, reactions: [], past: hours >= 7 * 24, ...t,
    },
    replies, me, myName: 'Sample Member',
  };
}

const MADE_UP: TalkThread[] = [
  thread('advice', 6, 'I told my book club I finished it. I never got past chapter three, and now they want me to lead the discussion.', [
    reply(char('Fox'), 5, 'Honestly? Half of them were probably bluffing too.'),
    reply(named('Rosa Sample'), 4, 'Lead with questions. Whoever asks the questions never has to answer them.'),
    reply(POSTER, 3, 'That is exactly what I was hoping someone would say.'),
    reply(char('Bear', 2), 1, 'Tell them! It makes a better story than the book did.'),
  ], { reactions: [{ emoji: '😂', count: 9, reactedByMe: false }, { emoji: '🫶', count: 4, reactedByMe: true }] }),
  thread('venting', 9, 'I am so tired of being the one who remembers every birthday.', [],
    { adviceWelcome: false, reactions: [{ emoji: '❤️', count: 12, reactedByMe: false }] }),
  thread('mine', 20, 'I have been pretending to like my sister-in-law\'s cooking for six years. Is it too late to say something?', [
    reply(char('Teacup'), 18, 'Six years is a commitment. Offer to cook together next time?'),
    reply(char('Moon'), 15, 'Say you are trying something new and bring a dish.'),
  ], { isMine: true, reactions: [{ emoji: '😭', count: 3, reactedByMe: false }] }, POSTER),
  thread('closed', 40, 'I said no to the promotion and nobody at home knows yet.', [
    reply(char('Lantern'), 38, 'You are allowed to want less. Tell them when you are ready.'),
    reply(POSTER, 30, 'Thank you. I told them tonight.'),
  ], { repliesOpen: false, reactions: [{ emoji: '👏', count: 21, reactedByMe: false }] }),
  thread('new', 2, 'How do you tell a friend you need a little space without losing them?', []),
  thread('past-advice', 9 * 24, 'I returned a library book four years late. In the dark. Through the slot.', [
    reply(char('Library Key'), 9 * 24 - 2, 'The librarians have seen worse. You are forgiven.'),
    reply(named('June Sample'), 9 * 24 - 5, 'Most libraries dropped late fees. Go back in through the front door!'),
  ], { reactions: [{ emoji: '😂', count: 17, reactedByMe: false }] }),
  thread('past-venting', 16 * 24, 'Nobody asked how my year went, so: it was hard, and I did it anyway.', [],
    { adviceWelcome: false, reactions: [{ emoji: '🫶', count: 33, reactedByMe: false }] }),
];

const find = (id: string): TalkThread => {
  const t = MADE_UP.find((x) => x.talk.id === id);
  if (!t) throw new Error('not found');
  return t;
};

// The next character: one nobody has here yet, at random. Once all 24 are
// taken, the set starts again as "Bear 2".
export function pickCharacter(taken: Who[], random: () => number = Math.random): Who {
  const used = taken.filter((w) => w.kind === 'character');
  for (let round = 1; ; round++) {
    const free = CHARACTERS.filter((c) => !used.some((w) => w.character === c && w.round === round));
    if (free.length) return char(free[Math.floor(random() * free.length)], round);
  }
}

// ── Calls ──────────────────────────────────────────────────────────────────

export async function loadTalks(past: boolean): Promise<Talk[]> {
  return MADE_UP.map((t) => t.talk).filter((t) => t.past === past)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function loadThread(id: string): Promise<TalkThread> {
  const t = find(id);
  return { ...t, replies: [...t.replies] };
}

export async function shareTalk(text: string, adviceWelcome: boolean): Promise<void> {
  MADE_UP.unshift(thread(`t${nextId++}`, 0, text, [], { isMine: true, adviceWelcome }, POSTER));
}

export async function reactToTalk(id: string, emoji: string): Promise<void> {
  const t = find(id);
  t.talk = { ...t.talk, reactions: toggleTalkReaction(t.talk.reactions, emoji) };
}

// The first reply settles how they appear here; later choices are ignored.
export async function sendReply(id: string, text: string, choice: WhoChoice | null): Promise<TalkReply> {
  const t = find(id);
  if (t.talk.past || !t.talk.adviceWelcome || !t.talk.repliesOpen) throw new Error('closed');
  if (!t.me) {
    if (!choice) throw new Error('no choice');
    t.me = choice === 'name' ? named(t.myName) : pickCharacter(t.replies.map((r) => r.who));
  }
  const sent = reply(t.me, 0, text, true);
  t.replies = [...t.replies, sent];
  t.talk = { ...t.talk, replyCount: t.replies.length };
  return sent;
}

// Only the Original Poster can.
export async function setRepliesOpen(id: string, open: boolean): Promise<void> {
  const t = find(id);
  if (!t.talk.isMine || t.talk.past) throw new Error('not allowed');
  t.talk = { ...t.talk, repliesOpen: open };
}
