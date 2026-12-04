import { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import { CaretLeft, Funnel } from '../../../../components/icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet } from '../../../../lib/api';
import { PR, prStyles, usePlayroom } from '../../../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import RoomHeader, { PlayRoomStatusStrip, ROOM_INTROS, roomHeaderButton } from '../../../../components/playroom/RoomHeader';
import FloatingBackButton from '../../../../components/FloatingBackButton';
import NewbiesFilterSheet, {
  EMPTY_FILTERS, filterCount, filterSections, pruneFilters, type NewbiesFilters,
} from '../../../../components/playroom/NewbiesFilterSheet';
import { CHAMPAGNE } from '../../../../components/playroom/playroomStyle';
import { spacing, colors } from '../../../../lib/theme';
import BookCard, { BookCardData } from '../../../../components/cozy/BookCard';

type NewReleasesData = {
  month: string;
  monthLabel: string;
  currentMonth: string;
  previousMonth: string | null;
  hasPrevious: boolean;
  isCurrent: boolean;
  sections: { genre: string; books: BookCardData[] }[];
};

export default function NewReleasesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<NewReleasesData | null>(null);
  const [loading, setLoading] = useState(true);
  // PlayRoom months: the room header says "Newbies" with the name of the
  // month shown, no theme (Newbies isn't tied to it). It follows the Last
  // Month / Current pill. `month` (YYYY-MM) opens a given month (last month,
  // from the archive).
  const params = useLocalSearchParams<{ month?: string }>();
  const playroom = usePlayroom();
  // PlayRoom: light status-bar icons over the plum strip and header. Classic
  // keeps the app's dark icons on the light page.
  useLightStatusBarWhileFocused(playroom);
  const startMonth = typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month) ? params.month : undefined;

  const load = async (month?: string) => {
    setLoading(true);
    try {
      const response = await apiGet<NewReleasesData>(
        '/cozy/new-releases' + (month ? `?month=${month}` : '')
      );
      setData(response ?? null);
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(startMonth);
  }, [startMonth]);

  const sections = useMemo(() => data?.sections ?? [], [data]);

  // PlayRoom: filter this month's Newbies in the app (genre, spice, tropes).
  const [filters, setFilters] = useState<NewbiesFilters>(EMPTY_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  // After Last Month / Current, keep only choices the shown month has.
  useEffect(() => { setFilters((f) => pruneFilters(f, sections)); }, [sections]);
  const filtering = playroom && filterCount(filters) > 0;
  const shownSections = useMemo(() => (filtering ? filterSections(sections, filters) : sections), [filtering, sections, filters]);
  const totalBooks = useMemo(() => sections.reduce((n, s) => n + s.books.length, 0), [sections]);
  const shownBooks = shownSections.reduce((n, s) => n + s.books.length, 0);

  // Pill state is driven entirely by the backend flags.
  const showPill = data ? (data.hasPrevious || !data.isCurrent) : false;
  const handlePill = () => {
    if (!data) return;
    if (data.isCurrent) {
      if (data.previousMonth) load(data.previousMonth);
    } else {
      load(); // return to current
    }
  };

  return (
    <View style={[styles.container, playroom && prStyles.page, { paddingTop: playroom ? 0 : insets.top }]}>
      {/* PlayRoom: plum behind the status bar, pinned while the header scrolls away. */}
      {playroom && <PlayRoomStatusStrip height={insets.top} />}
      {/* Back stays on screen while the page scrolls (RoomHeader keeps its spot). */}
      {playroom && <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" />}
      {/* Classic header (the PlayRoom header replaces it). */}
      {!playroom && (
      <>
      {/* MASTHEAD */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={[styles.backButton, playroom && prStyles.softButton]} onPress={() => router.back()}>
            <CaretLeft size={20} color={playroom ? PR.heading : '#0F2A48'} weight="bold" />
          </TouchableOpacity>
          <Text style={[styles.masthead, playroom && prStyles.heading]}>Between Covers</Text>
        </View>
        {showPill && (
          <TouchableOpacity style={[styles.pill, playroom && prStyles.roseOutline]} onPress={handlePill}>
            <Text style={[styles.pillText, playroom && prStyles.eyebrow]}>
              {data?.isCurrent ? '← Last Month' : 'Current →'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* TITLE BLOCK */}
      <View style={styles.titleBlock}>
        <Text style={styles.eyebrow}>NEW RELEASES</Text>
        {!!data?.monthLabel && <Text style={styles.monthLabel}>{data.monthLabel}</Text>}
        <Text style={styles.subtitle}>Fresh arrivals, sorted by genre</Text>
      </View>

      </>
      )}

      {/* BODY */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {playroom && (
          <>
            <RoomHeader
              name="Newbies"
              intro={ROOM_INTROS.newbies}
              monthKey={data && !data.isCurrent ? 'previous' : 'active'}
              showTheme={false}
              irisFrom="cozy/new-releases"
              style={{ marginHorizontal: -spacing.md, marginTop: -spacing.sm }}
              right={
                <TouchableOpacity
                  style={roomHeaderButton}
                  onPress={() => setFilterOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={filtering ? 'Filter Newbies (filters on)' : 'Filter Newbies'}
                >
                  <Funnel size={20} color={CHAMPAGNE} weight={filtering ? 'fill' : 'bold'} />
                </TouchableOpacity>
              }
            />
            <View style={styles.prSubRow}>
              <Text style={[styles.subtitle, prStyles.body, styles.prSubtitle]}>Fresh arrivals, sorted by genre</Text>
              {showPill && (
                <TouchableOpacity style={[styles.pill, prStyles.roseOutline]} onPress={handlePill}>
                  <Text style={[styles.pillText, prStyles.eyebrow]}>{data?.isCurrent ? '← Last Month' : 'Current →'}</Text>
                </TouchableOpacity>
              )}
            </View>
            {filtering && (
              <View style={styles.filterBar}>
                <Text style={[styles.filterBarText, prStyles.body]}>Showing {shownBooks} of {totalBooks}</Text>
                <TouchableOpacity onPress={() => setFilters(EMPTY_FILTERS)} accessibilityRole="button">
                  <Text style={[styles.filterBarText, prStyles.eyebrow, styles.filterBarClear]}>Clear filters</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
        ) : sections.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>📚</Text>
            <Text style={[styles.emptyTitle, playroom && prStyles.heading]}>Nothing new yet</Text>
            <Text style={[styles.emptyText, playroom && prStyles.body]}>
              No new releases for this month. Check back soon.
            </Text>
          </View>
        ) : shownSections.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={[styles.emptyTitle, prStyles.heading]}>No Newbies match these filters.</Text>
            <TouchableOpacity onPress={() => setFilters(EMPTY_FILTERS)} accessibilityRole="button">
              <Text style={[styles.filterBarText, prStyles.eyebrow, styles.filterBarClear]}>Clear filters</Text>
            </TouchableOpacity>
          </View>
        ) : (
          shownSections.map((section, i) => (
            <View key={`${section.genre}-${i}`} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, playroom && prStyles.eyebrow]}>{section.genre}</Text>
                <Text style={[styles.sectionCount, playroom && prStyles.eyebrow]}>{section.books.length}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollRow}>
                {section.books.map((book, j) => (
                  <BookCard key={book?.bookId ?? j} book={book} />
                ))}
              </ScrollView>
            </View>
          ))
        )}
        <View style={{ height: spacing.xl }} />
      </ScrollView>

      {playroom && (
        <NewbiesFilterSheet
          visible={filterOpen}
          sections={sections}
          value={filters}
          onChange={setFilters}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F4F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(15,42,72,0.06)', alignItems: 'center', justifyContent: 'center' },
  masthead: { fontSize: 24, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48' },
  pill: { borderWidth: 1, borderColor: '#ddd4c8', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: '300', color: '#9c8f7e', letterSpacing: 0.2 },
  titleBlock: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  // PlayRoom: the subtitle and the Last Month / Current pill under the room header.
  prSubRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, marginBottom: spacing.md },
  prSubtitle: { flex: 1, marginTop: 0 },
  // PlayRoom: "Showing 23 of 175 · Clear filters" while a filter is on.
  filterBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs, marginTop: -spacing.xs, marginBottom: spacing.md },
  filterBarText: { fontSize: 12 },
  filterBarClear: { fontWeight: '700' },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: '#B11E45', marginBottom: 4 },
  monthLabel: { fontSize: 34, fontFamily: 'Cormorant_700Bold_Italic', color: '#2a1f18', lineHeight: 38 },
  subtitle: { fontSize: 14, fontWeight: '300', fontStyle: 'italic', color: '#8a7c6e', marginTop: 4 },
  scrollContent: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  section: { marginBottom: spacing.lg },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, paddingHorizontal: spacing.xs },
  sectionTitle: { fontSize: 15, fontWeight: '400', letterSpacing: 1.6, textTransform: 'uppercase', color: '#7a6e62' },
  sectionCount: { fontSize: 11, fontWeight: '700', color: '#A9C0D4' },
  scrollRow: { gap: 14, paddingBottom: 4, paddingHorizontal: spacing.xs },
  emptyState: { alignItems: 'center', paddingTop: 64, gap: spacing.sm },
  emptyEmoji: { fontSize: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '600', fontStyle: 'italic', color: '#0F2A48' },
  emptyText: { fontSize: 13, color: '#6A5969', textAlign: 'center', lineHeight: 20, paddingHorizontal: spacing.xl },
});
