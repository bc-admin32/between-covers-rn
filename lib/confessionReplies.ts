import { apiGet, apiPost, ApiError } from './api';
import { parseSupport, refusalMessage, type ConfessionSupport } from './confessions';
import {
  readList, readMe, readReply, readTalk, talkCode,
  type ReplyAs, type Talk, type TalkCode, type TalkIds, type TalkMe, type TalkReply,
} from './confessionModel';

// Every call the confession reply screens make.

export const TRY_AGAIN = 'Something went wrong. Try again in a moment.';
const REPLIES = '/lounge/confession/replies';

const key = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

// Signed out, this reads the guest list: current only, without replies.
export async function listTalks(view: 'current' | 'past', lastKey: string | null): Promise<{ talks: Talk[]; nextKey: string | null }> {
  const res = await apiGet<Record<string, unknown>>(
    `/lounge/confession/list?view=${view}${lastKey ? `&lastKey=${encodeURIComponent(lastKey)}` : ''}`,
  );
  return { talks: readList(res?.confessions, readTalk), nextKey: key(res?.nextKey) };
}

// One page, in the shape useThreadReplies reads.
export type TalkThread = { talk: Talk; me: TalkMe };
export async function getReplies(ids: TalkIds, lastKey: string | null): Promise<{ thread: TalkThread; replies: TalkReply[]; nextKey: string | null }> {
  const res = await apiGet<Record<string, unknown>>(
    `${REPLIES}?promptId=${encodeURIComponent(ids.promptId)}&submissionSk=${encodeURIComponent(ids.submissionSk)}`
    + (lastKey ? `&lastKey=${encodeURIComponent(lastKey)}` : ''),
  );
  const talk = readTalk(res?.confession);
  if (!talk) throw new Error('no confession');
  return { thread: { talk, me: readMe(res.me) }, replies: readList(res.replies, readReply), nextKey: key(res.nextKey) };
}

export type TalkFailure =
  // Screening refused it: their text is kept. `support` opens the support view.
  | { ok: false; code: null; message: string; support: ConfessionSupport | null }
  | { ok: false; code: TalkCode | null; message: string; support: null };
export type TalkSuccess = { ok: true; reply: TalkReply | null; me: TalkMe | null; replyCount: number | null };
export type TalkResult = TalkSuccess | TalkFailure;

export function talkFailure(err: unknown): TalkFailure {
  const e = err instanceof ApiError ? err : null;
  return { ok: false, code: talkCode(e?.body), message: (e && refusalMessage(e.status, e.body)) ?? TRY_AGAIN, support: null };
}

// What AWS said, when it refused because replies are off; otherwise null.
export function repliesOffMessage(err: unknown): string | null {
  const failure = talkFailure(err);
  return failure.code === 'REPLIES_OFF' ? failure.message : null;
}

async function act(ids: TalkIds, action: string, fields: Record<string, unknown> = {}): Promise<TalkResult> {
  try {
    const res = await apiPost<Record<string, unknown>>(REPLIES, {
      promptId: ids.promptId, submissionSk: ids.submissionSk, action, ...fields,
    });
    if (res?.result === 'rejected_minor' || res?.result === 'rejected_violation') {
      return { ok: false, code: null, message: key(res.message) ?? "That couldn't be posted. Try rewording it.", support: parseSupport(res.support) };
    }
    return {
      ok: true, reply: readReply(res?.reply), me: res?.me ? readMe(res.me) : null,
      replyCount: typeof res?.replyCount === 'number' ? res.replyCount : null,
    };
  } catch (err) {
    return talkFailure(err);
  }
}

export const MAX_REPLY = 1000;

// replyAs only while they haven't chosen here yet.
export const sendReply = (ids: TalkIds, content: string, replyAs: ReplyAs | null, replyToId: string | null) =>
  act(ids, 'reply', { content, ...(replyAs && { replyAs }), ...(replyToId && { replyToId }) });
export const editReply = (ids: TalkIds, replyId: string, content: string) => act(ids, 'edit', { replyId, content });
export const deleteReply = (ids: TalkIds, replyId: string) => act(ids, 'delete', { replyId });
export const hideReply = (ids: TalkIds, replyId: string) => act(ids, 'hide', { replyId });
export const reactToReply = (ids: TalkIds, replyId: string, emoji: string) => act(ids, 'react', { replyId, emoji });
export const setRepliesOpen = (ids: TalkIds, open: boolean) => act(ids, 'setOpen', { open });

// Reports a confession itself: no replyId, and nothing about who wrote it.
// Returns the server's words either way.
export async function reportTalk(talk: Talk, reason: string, note: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await apiPost<{ message?: unknown }>('/lounge/report-post', {
      threadId: talk.threadId, promptId: talk.promptId, submissionSk: talk.sk, reason, note,
    });
    return { ok: true, message: key(res?.message) ?? 'Report submitted. Thank you.' };
  } catch (err) {
    return { ok: false, message: talkFailure(err).message };
  }
}

// The confession's own reactions use the call the page already had.
export const reactToTalk = (submissionSk: string, emoji: string) =>
  apiPost('/lounge/confession/react', { submissionSk, emoji });
