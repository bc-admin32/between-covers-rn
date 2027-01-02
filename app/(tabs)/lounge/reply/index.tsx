import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLandingRoute } from '../../../../components/lounge/useLandingRoute';
import { routeParam, threadRouteForReply } from '../../../../lib/notificationRoutes';
import { colors } from '../../../../lib/theme';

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
  const params = useLocalSearchParams<{ threadId?: string; replyId?: string }>();
  const threadId = routeParam(params.threadId);
  useLandingRoute(threadId ? threadRouteForReply(threadId, routeParam(params.replyId)) : '/(tabs)/lounge');
  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}
