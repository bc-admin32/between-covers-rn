import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLandingRoute } from '../../../../components/lounge/useLandingRoute';
import { REPLIES_ON } from '../../../../lib/confessionModel';
import { routeParam, talkRoute } from '../../../../lib/notificationRoutes';
import { colors } from '../../../../lib/theme';

// Landing route for replies to a confession, like lounge/reply:
// lounge/post?promptId=…&submissionSk=…&replyId=…
export default function LoungePostRoute() {
  const params = useLocalSearchParams<{ promptId?: string; submissionSk?: string; replyId?: string }>();
  const promptId = routeParam(params.promptId);
  const submissionSk = routeParam(params.submissionSk);
  useLandingRoute(REPLIES_ON && promptId && submissionSk
    ? talkRoute({ promptId, submissionSk }, routeParam(params.replyId)) : '/(tabs)/lounge');
  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}
