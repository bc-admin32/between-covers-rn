import { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Image,
} from 'react-native';
import { CaretLeft } from '../../../../components/icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet } from '../../../../lib/api';
import { PR, prStyles, usePlayroom } from '../../../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import RoomHeader, { PlayRoomStatusStrip, ROOM_INTROS, roomHeaderButton } from '../../../../components/playroom/RoomHeader';
import FloatingBackButton from '../../../../components/FloatingBackButton';
import { spacing, radius, colors } from '../../../../lib/theme';
import BookCard, { BookCardData } from '../../../../components/cozy/BookCard';
import { IRIS_AVATAR } from '../../../../lib/irisAvatar';

type OffShelfData = {
  enabled: boolean;
  blurb: string;
  books: BookCardData[];
};

export default function OffShelfScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<OffShelfData | null>(null);
  const [loaded, setLoaded] = useState(false);
  // PlayRoom months: "Keep Me Guessing" (opened from Between the Sheets).
  const playroom = usePlayroom();
  // PlayRoom: light status-bar icons over the plum strip and header. Classic
  // keeps the app's dark icons on the light page.
  useLightStatusBarWhileFocused(playroom);

  useEffect(() => {
    async function load() {
      try {
        const response = await apiGet<OffShelfData>('/cozy/off-shelf');
        setData(response ?? null);
      } catch {} finally {
        setLoaded(true);
      }
    }
    load();
  }, []);

  const books = data?.enabled ? (data.books ?? []) : [];

  const countRow = (
    <View style={styles.countRow}>
      <View style={styles.countLine} />
      {loaded && books.length > 0 && (
        <Text style={[styles.countText, playroom && prStyles.eyebrow]}>{books.length} {books.length === 1 ? 'Book' : 'Books'}</Text>
      )}
      <View style={styles.countLine} />
    </View>
  );

  return (
    <View style={[styles.container, playroom && prStyles.page, { paddingTop: playroom ? 0 : insets.top }]}>
      {/* PlayRoom: plum behind the status bar, pinned while the header scrolls away. */}
      {playroom && <PlayRoomStatusStrip height={insets.top} />}
      {/* Back stays on screen while the page scrolls (RoomHeader keeps its spot). */}
      {playroom && <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" />}
      {/* Classic header and Iris note (the PlayRoom header's intro replaces the note). */}
      {!playroom && (
      <>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={[styles.backButton, playroom && prStyles.softButton]}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/cozy' as any)}
          >
            <CaretLeft size={20} color={playroom ? PR.heading : '#0F2A48'} weight="bold" />
          </TouchableOpacity>
          <View>
            <Text style={[styles.headerLabel, playroom && prStyles.eyebrow]}>SUSPICIOUS BEHAVIOR</Text>
            <Text style={[styles.headerTitle, playroom && prStyles.heading]}>{playroom ? 'Keep Me Guessing' : 'Off The Shelf'}</Text>
          </View>
        </View>
        <TouchableOpacity style={[styles.irisButton, playroom && prStyles.cardBorder]} onPress={() => router.push('/iris/chat?from=cozy/off-shelf' as any)}>
          <Image source={{ uri: IRIS_AVATAR }} style={styles.irisAvatar} />
        </TouchableOpacity>
      </View>

      {/* IRIS NOTE — tagline, same treatment as sibling View All pages */}
      <View style={[styles.irisNote, playroom && prStyles.card]}>
        <Text style={styles.irisNoteIcon}>✦</Text>
        <Text style={[styles.irisNoteText, playroom && prStyles.body]}>
          If you weren't side-eyeing everyone already...you will be now. 💀📚
        </Text>
      </View>

      </>
      )}

      {/* COUNT */}
      {!playroom && countRow}

      {/* GRID */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.gridContent}>
        {playroom && (
          <>
            <RoomHeader name="Keep Me Guessing" intro={ROOM_INTROS.keepMeGuessing} irisFrom="cozy/off-shelf" style={{ marginHorizontal: -spacing.md }} />
            <View style={{ marginHorizontal: -spacing.md }}>{countRow}</View>
          </>
        )}
        {!loaded ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
        ) : books.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>📚</Text>
            <Text style={[styles.emptyTitle, playroom && prStyles.heading]}>Coming soon</Text>
            <Text style={[styles.emptyText, playroom && prStyles.body]}>Iris is still pulling together this month's picks. Check back soon.</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {books.map((book, i) => (
              <BookCard key={book?.bookId ?? i} book={book} style={styles.gridCard} />
            ))}
          </View>
        )}
        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F4F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(15,42,72,0.06)', alignItems: 'center', justifyContent: 'center' },
  headerLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: '#A9C0D4' },
  headerTitle: { fontSize: 26, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', lineHeight: 30 },
  irisButton: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#A9C0D4', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 3 },
  irisAvatar: { width: 44, height: 44, borderRadius: 22 },
  irisNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: spacing.md, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: '#D7E2E9' },
  irisNoteIcon: { fontSize: 14, marginTop: 1 },
  irisNoteText: { flex: 1, fontSize: 15, fontStyle: 'italic', color: '#6A5969', lineHeight: 22 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  countLine: { flex: 1, height: 1, backgroundColor: 'rgba(15,42,72,0.1)' },
  countText: { fontSize: 11, fontWeight: '700', color: '#A9C0D4', letterSpacing: 0.8, textTransform: 'uppercase' },
  gridContent: { paddingHorizontal: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  gridCard: { width: '45%' },
  emptyState: { alignItems: 'center', paddingTop: 64, gap: spacing.sm },
  emptyEmoji: { fontSize: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '600', fontStyle: 'italic', color: '#0F2A48' },
  emptyText: { fontSize: 13, color: '#6A5969', textAlign: 'center', lineHeight: 20, paddingHorizontal: spacing.xl },
});
