import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import TalkList from '../../../../../components/lounge/TalkList';
import { useLeaveWhenOff } from '../../../../../components/lounge/useLeaveWhenOff';
import { useRepliesScreen } from '../../../../../lib/repliesSwitch';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { spacing } from '../../../../../lib/theme';
import { useGuestRedirect } from '../../../../../lib/useGuest';

// Past Confessions: after 7 days on the main page, 30 more here, read-only.
export default function PastConfessionsRoute() {
  const on = useRepliesScreen();
  useLeaveWhenOff(on, '/(tabs)/lounge');
  return on ? <PastConfessions /> : <View style={styles.container} />;
}

// Nothing here can be edited, so nothing can be refused with support.
const nothing = () => {};

function PastConfessions() {
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const waiting = useGuestRedirect('reply', 'confession');
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {toast && (
        <View style={[styles.toast, { top: insets.top + spacing.sm }]} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>Past Confessions</Text>
      </LoungeTopBar>
      {!waiting && <TalkList view="past" onSupport={nothing} onToast={showToast} />}
    </View>
  );
}

const PAGE_BG = '#1A1A2E';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  toast: {
    position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 10,
    backgroundColor: 'rgba(253,250,246,0.95)', borderRadius: 12,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  toastText: { fontSize: 14, lineHeight: 20, color: '#1A1A2E', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
  title: { fontSize: 28, lineHeight: 34, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', flexShrink: 1, marginBottom: spacing.xs },
});
