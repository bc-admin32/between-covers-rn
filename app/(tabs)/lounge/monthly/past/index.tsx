import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import TalkCard from '../../../../../components/lounge/TalkCard';
import { REPLIES_ON, loadTalks, type Talk } from '../../../../../lib/confessionReplies';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { spacing } from '../../../../../lib/theme';

// Past Confessions: after 7 days on the main page, 30 more here, read-only.
export default function PastConfessionsRoute() {
  return REPLIES_ON ? <PastConfessions /> : <Redirect href="/(tabs)/lounge" />;
}

function PastConfessions() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const [talks, setTalks] = useState<Talk[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { loadTalks(true).then(setTalks).catch(() => setFailed(true)); }, []);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>Past Confessions</Text>
      </LoungeTopBar>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={styles.note}>Confessions move here after a week and stay for 30 days. You can read them, but not react or reply.</Text>
        {failed ? (
          <Text style={styles.note}>Something went wrong. Try again in a moment.</Text>
        ) : !talks ? (
          <ActivityIndicator color="#C4A882" style={{ marginTop: spacing.xl }} />
        ) : talks.length === 0 ? (
          <Text style={styles.note}>Nothing here yet.</Text>
        ) : talks.map((t) => (
          <TalkCard key={t.id} talk={t} onOpen={() => router.push(`/(tabs)/lounge/monthly/replies?id=${encodeURIComponent(t.id)}` as any)} />
        ))}
      </ScrollView>
    </View>
  );
}

const PAGE_BG = '#1A1A2E';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  title: { fontSize: 28, lineHeight: 34, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', flexShrink: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: 12 },
  note: { fontSize: 15, lineHeight: 22, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
});
