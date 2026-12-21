import { useEffect, useMemo, useState, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, SectionList,
  StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { Image } from 'expo-image';
import { CaretLeft, MagnifyingGlass } from '../../../../components/icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet, apiPost, hasSession } from '../../../../lib/api';
import { saveGuestBook } from '../../../../lib/guest';
import { LIBRARY_STATUSES, LIBRARY_STATUS_LABELS, type LibraryStatus } from '../../../../lib/libraryStatus';
import { spacing, radius, colors } from '../../../../lib/theme';
import { PRIMARY_SUBGENRES, TROPES } from '../../../../lib/tagTaxonomy';
import BookCardMeta from '../../../../components/cozy/BookCardMeta';
import { BookCardData } from '../../../../components/cozy/BookCard';
import RepresentationChips from '../../../../components/RepresentationChips';
import { repDefaultCounts } from '../../../../lib/representation';
import { IRIS_AVATAR } from '../../../../lib/irisAvatar';

type DiscoverItem = {
  workId: string;
  title: string;
  primaryAuthor: string;
  coverUrl: string | null;
  series?: string | null;
  seriesNumber?: number | null;
  spice?: number | null;
  spiceLevel?: string | null;
  tropes?: string[];
  primarySubgenre?: string | null;
  triggers?: string[];
};

type DiscoverSection = {
  type: string;
  label: string;
  items: DiscoverItem[];
};

type StatusType = LibraryStatus;

type Mode = 'search' | 'filter';
type TropeMode = 'any' | 'all';

// 0 = "No Spice" (clean romance: books store spice:0). Flows through the same
// filterSpices state + `spice=<CSV>` query as 1–5; only its chip renders differently.
const FILTER_SPICE_LEVELS = [0, 1, 2, 3, 4, 5];

type FilterResponse = {
  count: number;
  appliedFilters?: unknown;
  boundariesApplied: string[];
  // Books per representation group, with every other filter applied.
  repFacets?: Record<string, number>;
  books: BookCardData[];
};

// SectionList has no numColumns support (unlike FlatList), so the 3-column
// grid is built by hand: each section's items are pre-chunked into rows of
// NUM_COLUMNS, and each row is one virtualized SectionList row.
const NUM_COLUMNS = 3;

function chunkRows<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export default function LibraryDiscoverScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('search');

  // --- Text search (untouched) ---
  const [searchQuery, setSearchQuery] = useState('');
  const [sections, setSections] = useState<DiscoverSection[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const latestQueryRef = useRef('');

  // --- Filter/browse mode (reuses the Cozy catalog filter picker + endpoint) ---
  const [filterSpices, setFilterSpices] = useState<number[]>([]);
  const [filterGenres, setFilterGenres] = useState<string[]>([]);
  const [filterTropes, setFilterTropes] = useState<string[]>([]);
  const [filterTropeMode, setFilterTropeMode] = useState<TropeMode>('any');
  const [filterBooks, setFilterBooks] = useState<BookCardData[]>([]);
  const [filterReps, setFilterReps] = useState<string[]>([]);
  const [filterRepFacets, setFilterRepFacets] = useState<Record<string, number>>({});
  const [filterBoundaries, setFilterBoundaries] = useState<string[]>([]);
  const [isFiltering, setIsFiltering] = useState(false);

  const [added, setAdded] = useState<Record<string, true>>({});
  const [activeMenu, setActiveMenu] = useState<string | null>(null);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setSections([]);
      setHasSearched(false);
      setAdded({});
      return;
    }
    const timeout = setTimeout(() => runSearch(query), 400);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  async function runSearch(query: string) {
    latestQueryRef.current = query;
    setIsSearching(true);
    setHasSearched(true);
    setAdded({});
    try {
      const res = await apiGet<{ sections: DiscoverSection[] }>(`/library/discover?query=${encodeURIComponent(query)}`);
      if (latestQueryRef.current !== query) return;
      setSections(res.sections || []);
    } catch {
      if (latestQueryRef.current === query) setSections([]);
    } finally {
      if (latestQueryRef.current === query) setIsSearching(false);
    }
  }

  // Build the query string from active filters, matching the Cozy catalog
  // filter screen's shape (comma-joined enum keys / numbers).
  const filterQueryString = useMemo(() => {
    const parts: string[] = [];
    if (filterGenres.length) parts.push(`genre=${filterGenres.join(',')}`);
    if (filterSpices.length) parts.push(`spice=${[...filterSpices].sort((a, b) => a - b).join(',')}`);
    if (filterTropes.length) {
      parts.push(`tropes=${filterTropes.join(',')}`);
      parts.push(`tropeMode=${filterTropeMode}`);
    }
    if (filterReps.length) parts.push(`rep=${filterReps.join(',')}`);
    return parts.length ? `?${parts.join('&')}` : '';
  }, [filterGenres, filterSpices, filterTropes, filterTropeMode, filterReps]);

  useEffect(() => {
    if (mode !== 'filter') return;
    // Nothing picked yet: show the filters only. No request until a filter is
    // chosen (an empty filter returned the whole catalog, ~3 MB).
    if (!filterQueryString) {
      setFilterBooks([]);
      setFilterRepFacets({});
      setFilterBoundaries([]);
      setIsFiltering(false);
      return;
    }
    let cancelled = false;
    setIsFiltering(true);
    setAdded({});
    const timer = setTimeout(async () => {
      try {
        const res = await apiGet<FilterResponse>(`/catalog/filter${filterQueryString}`);
        if (cancelled) return;
        setFilterBooks(res?.books ?? []);
        setFilterRepFacets(res?.repFacets ?? {});
        setFilterBoundaries(res?.boundariesApplied ?? []);
      } catch {
        if (!cancelled) {
          setFilterBooks([]);
          setFilterRepFacets({});
          setFilterBoundaries([]);
        }
      } finally {
        if (!cancelled) setIsFiltering(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [mode, filterQueryString]);

  const toggle = <T,>(setter: React.Dispatch<React.SetStateAction<T[]>>) => (value: T) => {
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };
  const toggleFilterSpice = toggle(setFilterSpices);
  const toggleFilterGenre = toggle(setFilterGenres);
  const toggleFilterTrope = toggle(setFilterTropes);
  const toggleFilterRep = toggle(setFilterReps);

  const hasActiveFilters = filterSpices.length > 0 || filterGenres.length > 0 || filterTropes.length > 0 || filterReps.length > 0;
  const clearFilters = () => {
    setFilterSpices([]);
    setFilterGenres([]);
    setFilterTropes([]);
    setFilterTropeMode('any');
    setFilterReps([]);
  };

  // Normalize catalog-filter results (bookId/author) into the same item shape
  // the text-search results use (workId/primaryAuthor) so the existing grid +
  // add-to-library rendering below can serve both modes unchanged.
  const filterItems: DiscoverItem[] = filterBooks.map((b) => ({
    workId: b.bookId,
    title: b.title,
    primaryAuthor: b.author,
    coverUrl: b.coverUrl,
    spice: b.spice,
    spiceLevel: b.spiceLevel,
    tropes: b.tropes,
    primarySubgenre: b.primarySubgenre,
    triggers: b.triggers,
  }));

  const displaySections: DiscoverSection[] =
    mode === 'search' ? sections : filterItems.length > 0 ? [{ type: 'filtered', label: '', items: filterItems }] : [];
  const isLoading = mode === 'search' ? isSearching : isFiltering;

  // "✓ Added" and the menu closing happen at once; on failure the "+ Add"
  // button comes back with an error.
  async function addBook(book: DiscoverItem, status: StatusType) {
    if (added[book.workId]) return;
    setAdded((prev) => ({ ...prev, [book.workId]: true }));
    setActiveMenu(null);
    try {
      // Guests save on-device; flushed to the account after sign-up.
      if (!(await hasSession())) {
        await saveGuestBook({
          workId: book.workId,
          title: book.title,
          primaryAuthor: book.primaryAuthor,
          coverUrl: book.coverUrl ?? null,
          status,
          spice: book.spice,
          spiceLevel: book.spiceLevel,
          tropes: book.tropes,
          primarySubgenre: book.primarySubgenre,
          triggers: book.triggers,
        });
        return;
      }
      await apiPost('/library', {
        workId: book.workId,
        title: book.title,
        primaryAuthor: book.primaryAuthor,
        coverUrl: book.coverUrl ?? null,
        series: book.series ?? null,
        seriesNumber: book.seriesNumber ?? null,
        status,
        source: 'discover',
      });
    } catch {
      setAdded((prev) => {
        const next = { ...prev };
        delete next[book.workId];
        return next;
      });
      Alert.alert("Couldn't add this book", 'Please try again.');
    }
  }

  // Filtered so SectionList's ListEmptyComponent triggers reliably (sections
  // with zero items would otherwise still count as "present" data).
  const listSections = (isLoading ? [] : displaySections)
    .filter((s) => s.items.length > 0)
    .map((s) => ({ type: s.type, label: s.label, data: chunkRows(s.items, NUM_COLUMNS) }));

  // Filter chips live in ListHeaderComponent so they scroll as part of the
  // same SectionList instead of a separate wrapping ScrollView (which is
  // what let large result sets mount every grid item at once).
  const renderListHeader = () =>
    mode === 'filter' ? (
      <View style={styles.filterPanel}>
        <View style={styles.filterPanelHeader}>
          <Text style={styles.filterLabel}>Spice Level</Text>
          {hasActiveFilters && (
            <TouchableOpacity onPress={clearFilters}>
              <Text style={styles.clearFiltersText}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.pepperRow}>
          {FILTER_SPICE_LEVELS.map((n) => {
            const active = filterSpices.includes(n);
            const isNone = n === 0;
            return (
              <TouchableOpacity
                key={n}
                style={[styles.pepper, active && styles.pepperActive]}
                onPress={() => toggleFilterSpice(n)}
                activeOpacity={0.85}
              >
                {/* "No Spice" gets a teapot (clean/cozy), not a pepper — 0 peppers
                    would read as nothing selected. */}
                <Text style={[styles.pepperEmoji, !active && styles.pepperEmojiMuted]}>
                  {isNone ? '🫖' : '🌶️'}
                </Text>
                {isNone ? (
                  <Text style={[styles.noneLabel, active && styles.pepperNumActive]} numberOfLines={1}>
                    No Spice
                  </Text>
                ) : (
                  <Text style={[styles.pepperNum, active && styles.pepperNumActive]}>{n}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.filterLabel}>Genre</Text>
        <View style={styles.chipRow}>
          {PRIMARY_SUBGENRES.map((g) => {
            const active = filterGenres.includes(g.value);
            return (
              <TouchableOpacity
                key={g.value}
                style={[styles.genrePill, active && styles.genrePillActive]}
                onPress={() => toggleFilterGenre(g.value)}
                activeOpacity={0.85}
              >
                <Text style={[styles.genrePillText, active && styles.genrePillTextActive]}>
                  {g.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.tropeHeader}>
          <Text style={styles.filterLabel}>Tropes</Text>
          <View style={styles.tropeModeToggle}>
            {(['any', 'all'] as TropeMode[]).map((m) => {
              const active = filterTropeMode === m;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.tropeModeSegment, active && styles.tropeModeSegmentActive]}
                  onPress={() => setFilterTropeMode(m)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.tropeModeText, active && styles.tropeModeTextActive]}>
                    Match {m}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <View style={styles.chipRow}>
          {TROPES.map((t) => {
            const active = filterTropes.includes(t.key);
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tropePill, active && styles.tropePillActive]}
                onPress={() => toggleFilterTrope(t.key)}
                activeOpacity={0.85}
              >
                <Text style={[styles.tropePillText, active && styles.tropePillTextActive]}>
                  {t.emoji} {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* REPRESENTATION — leads + confirmed authors; only groups with books */}
        <RepresentationChips
          counts={Object.keys(filterRepFacets).length ? filterRepFacets : repDefaultCounts()}
          selected={filterReps}
          onToggle={toggleFilterRep}
          labelStyle={styles.filterLabel}
          rowStyle={styles.chipRow}
          chipStyle={styles.tropePill}
          chipActiveStyle={styles.tropePillActive}
          textStyle={styles.tropePillText}
          textActiveStyle={styles.tropePillTextActive}
          moreStyle={styles.repMore}
          moreTextStyle={styles.repMoreText}
        />

        {filterBoundaries.length > 0 && (
          <Text style={styles.boundaryNote}>
            Some books are hidden by your comfort settings.
          </Text>
        )}

        <View style={styles.divider} />
      </View>
    ) : null;

  const renderListEmpty = () => {
    if (isLoading) {
      return <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />;
    }
    if (mode === 'search' && hasSearched) {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No matches this time. Try another title, author, or series.
          </Text>
        </View>
      );
    }
    // Before a search the page stays clean: the placeholder already says what to type.
    if (mode === 'search' && !hasSearched) return null;
    if (mode === 'filter') {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            {hasActiveFilters ? 'No matches. Try broadening your filters.' : 'Pick a filter above to see books.'}
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>

      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <CaretLeft size={20} color="#0F2A48" weight="bold" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerLabel}>FIND MORE BOOKS</Text>
          <Text style={styles.headerTitle}>Find Your Next Read</Text>
        </View>
        <TouchableOpacity
          style={styles.irisButton}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Chat with Iris"
          onPress={() => router.push('/iris/chat?from=library/discover' as any)}
        >
          <Image
            source={{ uri: IRIS_AVATAR }}
            style={styles.irisAvatar}
          />
        </TouchableOpacity>
      </View>

      {/* Iris, as supporting text under the heading: no card. */}
      <Text style={styles.irisLine}>
        Not sure what you're in the mood for? Ask me. I know a thing or two about finding your next obsession.
      </Text>

      {/* MODE SWITCH */}
      <View style={styles.modeSwitch}>
        <TouchableOpacity
          style={[styles.modeTab, mode === 'search' && styles.modeTabActive]}
          onPress={() => setMode('search')}
          activeOpacity={0.85}
        >
          <Text style={[styles.modeTabText, mode === 'search' && styles.modeTabTextActive]}>Search</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeTab, mode === 'filter' && styles.modeTabActive]}
          onPress={() => setMode('filter')}
          activeOpacity={0.85}
        >
          <Text style={[styles.modeTabText, mode === 'filter' && styles.modeTabTextActive]}>Browse Filters</Text>
        </TouchableOpacity>
      </View>

      {/* SEARCH */}
      {mode === 'search' && (
        <>
          <View style={styles.searchContainer}>
            <MagnifyingGlass size={18} color="#6E6255" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search titles, authors, or series"
              placeholderTextColor="#6E6255"
              style={styles.searchInput}
              returnKeyType="search"
            />
          </View>
          <View style={styles.divider} />
        </>
      )}

      {/* RESULTS */}
      {/* Virtualized: SectionList row-chunks each section's items into groups
          of NUM_COLUMNS so a large filter result (e.g. 2,000+ books) only
          mounts the rows currently near-screen instead of every card at
          once. SectionList over FlatList because search mode can return
          multiple labeled sections — FlatList has no section support, so
          the grid columns are pre-chunked into rows here instead of relying
          on numColumns. */}
      <SectionList
        style={styles.results}
        sections={listSections}
        keyExtractor={(_row, index) => `row-${index}`}
        renderItem={({ item: row }) => (
          <View style={styles.gridRow}>
            {row.map((book) => (
              <DiscoverBookCard
                key={book.workId}
                book={book}
                isAdded={!!added[book.workId]}
                isMenuOpen={activeMenu === book.workId}
                onPress={() => router.push(`/book?workId=${book.workId}` as any)}
                onToggleMenu={() => setActiveMenu(activeMenu === book.workId ? null : book.workId)}
                onAdd={(status) => addBook(book, status)}
              />
            ))}
          </View>
        )}
        renderSectionHeader={({ section }) =>
          section.label ? <Text style={styles.sectionLabel}>{section.label}</Text> : null
        }
        renderSectionFooter={() => <View style={{ height: spacing.xl }} />}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderListEmpty}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.resultsContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        // iOS: the last results can scroll up above the keyboard.
        automaticallyAdjustKeyboardInsets
        initialNumToRender={6}
        windowSize={5}
        removeClippedSubviews
      />
    </View>
  );
}

function DiscoverBookCard({
  book,
  isAdded,
  isMenuOpen,
  onPress,
  onToggleMenu,
  onAdd,
}: {
  book: DiscoverItem;
  isAdded: boolean;
  isMenuOpen: boolean;
  onPress: () => void;
  onToggleMenu: () => void;
  onAdd: (status: StatusType) => void;
}) {
  return (
    <View style={styles.gridItem}>
      <TouchableOpacity onPress={onPress}>
        <View style={styles.coverWrapper}>
          {book.coverUrl ? (
            <Image
              source={{ uri: book.coverUrl }}
              style={styles.coverImage}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View style={[styles.coverImage, styles.noCover]}>
              <Text style={styles.noCoverText}>No cover</Text>
            </View>
          )}
        </View>
        <Text style={styles.bookTitle} numberOfLines={2}>{book.title}</Text>
        <Text style={styles.bookAuthor} numberOfLines={1}>{book.primaryAuthor}</Text>
        <BookCardMeta spice={book.spice} tropes={book.tropes} />
      </TouchableOpacity>

      {isAdded ? (
        <View style={styles.addedRow}>
          <Text style={styles.addedText}>✓ Added</Text>
        </View>
      ) : (
        <View>
          <TouchableOpacity style={styles.addButton} onPress={onToggleMenu}>
            <Text style={styles.addButtonText}>+ Add</Text>
          </TouchableOpacity>
          {isMenuOpen && (
            <View style={styles.addMenu}>
              {LIBRARY_STATUSES.map((status) => (
                <TouchableOpacity
                  key={status}
                  style={styles.addMenuItem}
                  onPress={() => onAdd(status)}
                >
                  <Text style={styles.addMenuItemText}>
                    {LIBRARY_STATUS_LABELS[status]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0EDE4' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  backButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(15,42,72,0.06)', alignItems: 'center', justifyContent: 'center' },
  backArrow: { fontSize: 18, color: '#0F2A48', fontWeight: '600' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, color: '#B83255' },
  // Wraps on small screens instead of crowding the back button or Iris.
  headerTitle: { fontSize: 22, fontWeight: '600', color: '#0F2A48', fontStyle: 'italic', textAlign: 'center' },
  irisButton: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#C4A882', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 3 },
  irisAvatar: { width: 44, height: 44, borderRadius: 22 },
  irisLine: { fontSize: 14, fontStyle: 'italic', color: '#6A5969', lineHeight: 20, textAlign: 'center', marginHorizontal: spacing.lg, marginBottom: spacing.md },
  modeSwitch: { flexDirection: 'row', marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: '#fff', borderRadius: 999, borderWidth: 1.5, borderColor: '#8E8478', padding: 3 },
  modeTab: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  modeTabActive: { backgroundColor: '#0F2A48' },
  modeTabText: { fontSize: 12, fontWeight: '700', color: '#6E6255' },
  modeTabTextActive: { color: '#fff' },
  filterPanel: { marginBottom: spacing.sm },
  filterPanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterLabel: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: '#6E6255', marginBottom: 12 },
  clearFiltersText: { fontSize: 11, fontWeight: '400', color: '#6E6255', letterSpacing: 0.2 },
  pepperRow: { flexDirection: 'row', gap: 10, marginBottom: spacing.lg },
  pepper: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#D7E2E9' },
  pepperActive: { backgroundColor: '#FDE8ED', borderColor: '#B83255' },
  pepperEmoji: { fontSize: 24 },
  pepperEmojiMuted: { opacity: 0.25 },
  pepperNum: { fontSize: 10, fontWeight: '700', color: '#6E6255', marginTop: 4 },
  pepperNumActive: { color: '#B83255' },
  noneLabel: { fontSize: 8, fontWeight: '700', color: '#6E6255', marginTop: 4, textAlign: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.lg },
  genrePill: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: '#D7E2E9' },
  genrePillActive: { backgroundColor: '#0F2A48', borderColor: '#0F2A48' },
  genrePillText: { fontSize: 12, fontWeight: '400', color: '#6A5969' },
  genrePillTextActive: { color: '#fff', fontWeight: '600' },
  tropeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tropePill: { backgroundColor: 'rgba(15,42,72,0.06)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  tropePillActive: { backgroundColor: '#0F2A48' },
  tropePillText: { fontSize: 10, fontWeight: '700', color: '#6A5969', textTransform: 'uppercase', letterSpacing: 0.5 },
  // Representation "Show more" sits under chipRow (which has a bottom margin).
  repMore: { alignSelf: 'flex-start', marginTop: -spacing.md, marginBottom: spacing.lg },
  repMoreText: { fontSize: 12, fontWeight: '700', color: '#6A5969' },
  tropePillTextActive: { color: '#fff' },
  tropeModeToggle: { flexDirection: 'row', borderRadius: 20, borderWidth: 1, borderColor: '#D7E2E9', overflow: 'hidden', marginBottom: 12 },
  tropeModeSegment: { paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#fff' },
  tropeModeSegmentActive: { backgroundColor: '#A9C0D4' },
  tropeModeText: { fontSize: 9, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, color: '#6E6255' },
  tropeModeTextActive: { color: '#0F2A48' },
  boundaryNote: { fontSize: 12, fontStyle: 'italic', color: '#6E6255', textAlign: 'center', marginBottom: spacing.md, lineHeight: 18 },
  searchContainer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46, marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: '#fff', borderRadius: 999, borderWidth: 1.5, borderColor: '#8E8478', paddingHorizontal: spacing.md },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F2A48' },
  divider: { height: 1, backgroundColor: 'rgba(15,42,72,0.08)', marginHorizontal: spacing.lg, marginBottom: spacing.md },
  results: { flex: 1 },
  resultsContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  emptyState: { paddingTop: 48, alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#6A5969', fontWeight: '300', lineHeight: 22, textAlign: 'center' },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: '#6E6255', marginBottom: spacing.md },
  // SectionList's renderItem gets one pre-chunked row (NUM_COLUMNS items) at
  // a time — gap covers horizontal space between items, marginBottom the
  // vertical space between rows (replacing the old flexWrap grid's gap).
  gridRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  gridItem: { width: '30%' },
  coverWrapper: { width: '100%', aspectRatio: 2 / 3, borderRadius: 6, overflow: 'hidden', backgroundColor: '#D7E2E9', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 3, marginBottom: 4 },
  coverImage: { width: '100%', height: '100%' },
  noCover: { alignItems: 'center', justifyContent: 'center' },
  noCoverText: { fontSize: 9, color: '#6E6255' },
  bookTitle: { fontSize: 9, fontWeight: '700', color: '#0F2A48', lineHeight: 13, marginBottom: 2 },
  bookAuthor: { fontSize: 8, fontWeight: '400', color: '#6E6255', marginBottom: 4 },
  addedRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3 },
  addedText: { fontSize: 9, fontWeight: '700', color: '#B83255' },
  // 32pt tall so it's an easy tap.
  addButton: { width: '100%', height: 32, borderRadius: 999, backgroundColor: 'rgba(15,42,72,0.07)', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  addButtonText: { fontSize: 11, fontWeight: '700', color: '#0F2A48', letterSpacing: 0.4 },
  addMenu: { position: 'absolute', bottom: '100%', left: 0, right: 0, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D7E2E9', borderRadius: radius.md, overflow: 'hidden', zIndex: 40, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 20, elevation: 6 },
  addMenuItem: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0ede4' },
  addMenuItemText: { fontSize: 11, fontWeight: '600', color: '#0F2A48' },
});