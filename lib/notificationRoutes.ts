// Push payload → app route. The backend sends the same keys on every platform
// (iOS top-level APNs keys, Android FCM data, Fire ADM data):
//   iris_live:     { type: 'iris_live' }                     → Lounge tab
//   (legacy)       { screen: 'lounge' }                      → Lounge tab
//   lounge_reply:  { type: 'lounge_reply', threadId, replyId,
//                    deepLink: 'lounge/reply?threadId=…&replyId=…' }
// Fire OS doesn't come through here: its native ADM handler opens `deepLink`
// directly, which lands on app/(tabs)/lounge/reply.

type NotificationData = Record<string, unknown> | null | undefined;

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function replyRoute(threadId: string, replyId: string | null): string {
  return (
    `/(tabs)/lounge/reply?threadId=${encodeURIComponent(threadId)}` +
    (replyId ? `&replyId=${encodeURIComponent(replyId)}` : '')
  );
}

export function routeForNotification(data: NotificationData): string | null {
  if (!data) return null;
  if (data.type === 'lounge_reply') {
    const threadId = str(data.threadId);
    // No thread: nothing specific to open, fall back to the Lounge.
    return threadId ? replyRoute(threadId, str(data.replyId)) : '/(tabs)/lounge';
  }
  if (data.type === 'iris_live' || data.screen === 'lounge') return '/(tabs)/lounge';
  return null;
}

// Iris Thoughts threads have their own screen. Their pk starts with
// IRIS#CHAT# (the Lambdas check that prefix literally, and reply pushes pass
// the stored pk through unchanged); everything else, Book Club included, is
// a regular thread.
export function threadRouteForReply(threadId: string, replyId: string | null): string {
  const base = threadId.startsWith('IRIS#CHAT#') ? '/(tabs)/lounge/iris-thoughts' : '/(tabs)/lounge/thread';
  return (
    `${base}?id=${encodeURIComponent(threadId)}` +
    (replyId ? `&replyId=${encodeURIComponent(replyId)}` : '')
  );
}
