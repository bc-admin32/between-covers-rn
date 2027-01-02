// Push payload → app route. The backend sends the same keys on every platform
// (iOS top-level APNs keys, Android FCM data, Fire ADM data):
//   iris_live:     { type: 'iris_live' }                     → Lounge tab
//   (legacy)       { screen: 'lounge' }                      → Lounge tab
//   lounge_reply:  { type: 'lounge_reply', threadId, replyId,
//                    deepLink: 'lounge/reply?threadId=…&replyId=…' }
//   lounge_post_reply (a reply to a confession): { type, promptId,
//                    submissionSk, replyId,
//                    deepLink: 'lounge/post?promptId=…&submissionSk=…&replyId=…' }
// Fire OS doesn't come through here: its native ADM handler opens `deepLink`
// directly, which lands on app/(tabs)/lounge/reply (or lounge/post).

import type { TalkIds } from './confessionModel';

type NotificationData = Record<string, unknown> | null | undefined;

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function replyRoute(threadId: string, replyId: string | null): string {
  return (
    `/(tabs)/lounge/reply?threadId=${encodeURIComponent(threadId)}` +
    (replyId ? `&replyId=${encodeURIComponent(replyId)}` : '')
  );
}

// A confession and its replies.
export const talkRoute = (ids: TalkIds, replyId: string | null = null): string => talkHref('monthly/replies', ids, replyId);
const talkHref = (screen: string, ids: TalkIds, replyId: string | null): string =>
  `/(tabs)/lounge/${screen}?promptId=${encodeURIComponent(ids.promptId)}&submissionSk=${encodeURIComponent(ids.submissionSk)}`
  + (replyId ? `&replyId=${encodeURIComponent(replyId)}` : '');

// A route param. Expo Router decodes once; IDs like THREAD%23… can arrive
// still encoded.
export function routeParam(v: string | string[] | undefined): string | null {
  const first = Array.isArray(v) ? v[0] : v;
  if (!first) return null;
  try { return decodeURIComponent(first); } catch { return first; }
}

export function routeForNotification(data: NotificationData): string | null {
  if (!data) return null;
  if (data.type === 'lounge_reply') {
    const threadId = str(data.threadId);
    // No thread: nothing specific to open, fall back to the Lounge.
    return threadId ? replyRoute(threadId, str(data.replyId)) : '/(tabs)/lounge';
  }
  // With replies off, that screen opens the confessions instead.
  if (data.type === 'lounge_post_reply') {
    const promptId = str(data.promptId);
    const submissionSk = str(data.submissionSk);
    return promptId && submissionSk ? talkHref('post', { promptId, submissionSk }, str(data.replyId)) : '/(tabs)/lounge';
  }
  if (data.type === 'iris_live' || data.screen === 'lounge') return '/(tabs)/lounge';
  return null;
}

// Iris Has Thoughts threads have their own screen. Their pk is
// THREAD#iris-<date> (Lounge week threads) or, for older ones, starts with
// IRIS#CHAT#. Reply pushes pass the stored pk through unchanged, and the
// Lambdas check these prefixes literally. Everything else, Book Club
// included, is a regular thread. Without the card's title/prompt params the
// Iris screen uses the thread's own topicLabel/body.
const isIrisThoughtsThread = (threadId: string) =>
  threadId.startsWith('IRIS#CHAT#') || threadId.startsWith('THREAD#iris-');

export function threadRouteForReply(threadId: string, replyId: string | null): string {
  const base = isIrisThoughtsThread(threadId) ? '/(tabs)/lounge/iris-thoughts' : '/(tabs)/lounge/thread';
  return (
    `${base}?id=${encodeURIComponent(threadId)}` +
    (replyId ? `&replyId=${encodeURIComponent(replyId)}` : '')
  );
}
