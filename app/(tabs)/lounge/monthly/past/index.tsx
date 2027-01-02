import { StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import TalkList from '../../../../../components/lounge/TalkList';
import { REPLIES_ON } from '../../../../../lib/confessionModel';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { spacing } from '../../../../../lib/theme';
import { useGuestRedirect } from '../../../../../lib/useGuest';

// Past Confessions: after 7 days on the main page, 30 more here, read-only.
export default function PastConfessionsRoute() {
  return REPLIES_ON ? <PastConfessions /> : <Redirect href="/(tabs)/lounge" />;
}

// Nothing here can be edited, so nothing can be refused or announced.
const nothing = () => {};

function PastConfessions() {
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const waiting = useGuestRedirect('reply', 'confession');
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>Past Confessions</Text>
      </LoungeTopBar>
      {!waiting && <TalkList view="past" onSupport={nothing} onToast={nothing} />}
    </View>
  );
}

const PAGE_BG = '#1A1A2E';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  title: { fontSize: 28, lineHeight: 34, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', flexShrink: 1, marginBottom: spacing.xs },
});
