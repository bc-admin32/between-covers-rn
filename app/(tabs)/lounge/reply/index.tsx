import { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors } from '../../../../lib/theme';
import { threadRouteForReply } from '../../../../lib/notificationRoutes';
import { hasLaunchRouted, isAppOpen, setPendingRoute } from '../../../../lib/pendingNav';

const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Expo Router decodes params once; IDs like THREAD%23… can arrive still
// encoded (the thread screens decode again for the same reason).
const decode = (v: string | undefined): string | null => {
  if (!v) return null;
  try { return decodeURIComponent(v); } catch { return v; }
};

// Landing route for reply notifications: lounge/reply?threadId=…&replyId=…
// It's the deepLink Fire OS opens directly, and where the iOS/Android tap
// handler sends lounge_reply taps. It renders nothing; it picks the thread
// screen (Iris Thoughts or regular) and hands over replyId.
//
// A deep link can open this route as the very first screen, skipping the
// launch gate in app/index.tsx (session resolve, Face ID). So unless the app
// is already open, the target is parked and the user is sent through the gate
// (or back to the screen they were on, e.g. login); app/_layout.tsx opens the
// parked target once the app is open.
export default function LoungeReplyRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ threadId?: string; replyId?: string }>();

  useEffect(() => {
    const threadId = decode(firstParam(params.threadId));
    const replyId = decode(firstParam(params.replyId));
    const target = threadId ? threadRouteForReply(threadId, replyId) : '/(tabs)/lounge';

    if (isAppOpen()) {
      router.replace(target as any);
      return;
    }

    setPendingRoute(target);
    if (!hasLaunchRouted()) {
      // Cold start straight into this route: run the launch gate first.
      router.replace('/' as any);
    } else if (router.canGoBack()) {
      // Opened over login / age gate / paywall: stay there.
      router.back();
    } else {
      router.replace('/(auth)/login' as any);
    }
    // Runs once per mount; the params can't change for this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}
