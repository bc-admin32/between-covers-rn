import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, Modal, FlatList,
  StyleSheet, ActivityIndicator, Image, Linking, useWindowDimensions, AppState,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight } from '../../../components/icons';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { MovieDetailSheet, type VisualItem } from './media/index';
import { apiGet } from '../../../lib/api';
import { usePopupOpen } from '../../../lib/popups';
import { track } from '../../../lib/analytics';
import { spacing, radius, colors } from '../../../lib/theme';
import { parseLocalEndOfDay } from '../../../lib/dateUtils';
import AffiliateDisclosure from '../../../components/AffiliateDisclosure';
import BookCard, { BookCardData } from '../../../components/cozy/BookCard';
import BookOfMonthCard, { type BookOfMonth } from '../../../components/cozy/BookOfMonthCard';
import PlayRoomHome from '../../../components/playroom/PlayRoomHome';
import { hasLayoutField, setActiveCozyLayout, setMonthThemes, setSavedCozyLayout, useActiveCozyLayout } from '../../../lib/cozyLayout';
import { IRIS_AVATAR } from '../../../lib/irisAvatar';

// Home payload cache (also read by cozy/author for its first paint). Bumped
// for the scroll-row payload (?rows=scroll) so an old 3-item response is
// never shown; the previous key is deleted on load.
const CACHE_KEY = 'bc_cozy_cache_v2';
const LEGACY_CACHE_KEY = 'bc_cozy_cache';
// Server-ordered, server-capped rows for Iris's Shelf / Visual Escapes /
// Cozy Extras. The full pages keep using ?view=full.
const COZY_HOME_PATH = '/cozy/home?rows=scroll';

// Home rows show ~2.5 cards so the cut-off third hints there's more.
const ROW_SIDE_PADDING = 16; // styles.scrollContent paddingHorizontal (spacing.md)
const ROW_GAP = 14;
const ROW_VISIBLE_CARDS = 2.5;
// Off The Shelf isn't capped server-side (unlike the ?rows=scroll rows).
const OFF_SHELF_HOME_CAP = 12;

/* ─── TYPES ─── */

type BookItem = {
  workId: string;
  title: string;
  primaryAuthor: string;
  coverUrl: string;
  genres?: string[];
};

type AuthorSpotlight = {
  id: string;
  monthLabel: string;
  name: string;
  role: 'author' | 'narrator';
  headshotUrl: string;
  quoteShort: string;
  quoteFull: string;
  quoteSource: string | null;
  bioShort: string | null;
  bio: string;
  sitWithMe: string | null;
  instagramUrl: string | null;
  tiktokUrl: string | null;
  websiteUrl: string | null;
  promo: { code?: string; label?: string; discount?: string; startDate?: string; endDate?: string } | null;
  featuredBooks: Array<{ workId: string; title: string; author: string; coverUrl: string }>;
};

type OffShelfData = {
  enabled: boolean;
  blurb: string;
  books: BookCardData[];
};

type CozyData = {
  weekId: string;
  monthLabel?: string;
  theme: { title: string; tagline: string };
  // "playroom" shows The PlayRoom; anything else (or missing) is classic.
  layout?: string;
  tiles?: Record<string, boolean>;
  sections: {
    spotlight?: { book: BookItem | null; alignment: any };
    // The month's Book of the Month (also first in `books`), or absent.
    bookOfMonth?: (BookOfMonth & { isBookOfMonth?: boolean }) | null;
    books?: BookItem[];
    visual?: VisualItem[];
    enhancements?: VisualItem[];
    ENHANCEMENTS?: VisualItem[];
    LIFESTYLE?: VisualItem[];
    lifestyle?: VisualItem[];
    items?: VisualItem[];
    authorSpotlight?: AuthorSpotlight | null;
    // Indie & Newbie Authors (0–2), shown on the PlayRoom's Spotlight page.
    indieSpotlights?: unknown[] | null;
  };
};

/* ─── HELPERS ─── */

function resolveLifestyleItems(sections: CozyData['sections']): VisualItem[] {
  const candidates = [
    sections?.LIFESTYLE,
    sections?.lifestyle,
    sections?.enhancements,
    sections?.ENHANCEMENTS,
    sections?.items,
  ].filter(Array.isArray) as VisualItem[][];
  return candidates.reduce<VisualItem[]>((best, cur) => (cur.length >= best.length ? cur : best), []);
}

function isPromoActive(endDate?: string): boolean {
  if (!endDate) return false;
  return new Date() <= parseLocalEndOfDay(endDate);
}

async function openLink(url: string) {
  // For ALL admin-supplied URLs (including Spotify), try Linking.openURL
  // first. iOS Universal Links route open.spotify.com URLs to the Spotify
  // app when installed, and to Safari otherwise. No manual URI conversion
  // needed — converting strips query params Spotify's URI scheme rejects.
  try {
    await Linking.openURL(url);
  } catch {
    // Fallback for the rare case where Linking.openURL throws (malformed
    // URL, no handler at all). Use the in-app browser so the user still
    // gets a usable preview.
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      // Both failed — silently give up. User stays on the current screen
      // with no error popup, which is better UX than the iOS
      // "Couldn't Open Link" alert.
    }
  }
}

/* ─── PROMO CODE ─── */

function PromoCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.promoContainer}>
      <View style={styles.promoText}>
        <Text style={styles.promoLabel}>Use code</Text>
        <Text style={styles.promoCode} numberOfLines={1}>{code}</Text>
      </View>
      <TouchableOpacity
        style={[styles.promoCopyButton, copied && styles.promoCopyButtonActive]}
        onPress={() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }}
      >
        <Text style={[styles.promoCopyText, copied && styles.promoCopyTextActive]}>
          {copied ? 'Copied!' : 'Copy'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/* ─── RECIPE MODAL ─── */

function RecipeModal({ item, onClose }: { item: VisualItem; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={onClose} />
      <View style={styles.recipeSheet}>
        <View style={styles.sheetHandle} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.recipeContent}>
          {item.imageUrl && (
            <View style={styles.recipeImage}>
              <Image source={{ uri: item.imageUrl }} style={styles.recipeImageImg} resizeMode="cover" />
            </View>
          )}
          <Text style={styles.recipeLabel}>🍽️ Recipe</Text>
          <Text style={styles.recipeTitle}>{item.title}</Text>
          <View style={styles.recipeDivider} />
          {item.description
            ? <Text style={styles.recipeBody}>{item.description}</Text>
            : <Text style={styles.recipeEmpty}>Recipe details coming soon.</Text>
          }
          {item.promo?.discountCode && isPromoActive(item.promo?.endDate) && (
            <View style={{ marginTop: spacing.lg }}>
              <PromoCode code={item.promo.discountCode} />
            </View>
          )}
          {item.affiliateLink && (
            <TouchableOpacity
              style={styles.shopButton}
              onPress={() => Linking.openURL(item.affiliateLink!).catch(() => {})}
            >
              <Text style={styles.shopButtonText}>Shop Ingredients →</Text>
            </TouchableOpacity>
          )}
          <View style={{ height: spacing.xl }} />
        </ScrollView>
        <TouchableOpacity style={styles.sheetClose} onPress={onClose}>
          <Text style={styles.sheetCloseText}>✕</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

/* ─── SHARED COMPONENTS ─── */

function Divider() {
  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerStar}>✦</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

function SectionHeader({ title, onViewAll }: { title: string; onViewAll?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onViewAll && (
        <TouchableOpacity onPress={onViewAll}>
          <Text style={styles.viewAll}>View All →</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// Horizontal home row: renders `data` in the order given (no client-side
// re-sorting), with no scroll indicator.
function ScrollRow<T>({ data, keyFor, render }: {
  data: T[]; keyFor: (item: T, index: number) => string; render: (item: T) => React.ReactElement;
}) {
  return (
    <FlatList
      horizontal
      data={data}
      keyExtractor={keyFor}
      renderItem={({ item }) => render(item)}
      showsHorizontalScrollIndicator={false}
      ItemSeparatorComponent={RowGap}
      contentContainerStyle={styles.rowContent}
    />
  );
}

function RowGap() {
  return <View style={{ width: ROW_GAP }} />;
}

function SmallBookCard({ book, onPress, width }: { book: BookItem; onPress: () => void; width?: number }) {
  return (
    <TouchableOpacity style={[styles.smallBookCard, width != null && { width }]} onPress={onPress}>
      <View style={styles.smallBookCover}>
        <Image source={{ uri: book.coverUrl }} style={styles.smallBookCoverImage} />
      </View>
      <Text style={styles.smallBookTitle} numberOfLines={2}>{book.title}</Text>
      <Text style={styles.smallBookAuthor} numberOfLines={1}>{book.primaryAuthor}</Text>
    </TouchableOpacity>
  );
}

// Unified card — same layout for both Visual Escapes and Cozy Lifestyle Picks.
// Category label + title only; no platform logos, no streaming badges.
function ItemCard({ item, onPress, width }: { item: VisualItem; onPress: () => void; width?: number }) {
  return (
    <TouchableOpacity style={[styles.itemCard, width != null && { width }]} onPress={onPress}>
      <View style={styles.itemCover}>
        <Image source={{ uri: item.imageUrl }} style={styles.itemCoverImage} />
      </View>
      {item.category && (
        <Text style={styles.itemCategory}>{item.category}</Text>
      )}
      <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
    </TouchableOpacity>
  );
}

/* ─── MAIN SCREEN ─── */

export default function CozyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [data, setData] = useState<CozyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [offShelf, setOffShelf] = useState<OffShelfData | null>(null);
  const [activeRecipe, setActiveRecipe] = useState<VisualItem | null>(null);
  const [activeMovie, setActiveMovie] = useState<VisualItem | null>(null);
  const [movieSheetOpen, setMovieSheetOpen] = useState(false);
  usePopupOpen(movieSheetOpen || !!activeRecipe);
  const layout = useActiveCozyLayout();

  // Last /cozy/home body we rendered, so a focus refetch that returns the
  // same payload doesn't re-render (or re-fire section analytics).
  const lastBodyRef = useRef<string | null>(null);
  // Set while applying a focus refetch so cozy_section_viewed isn't re-sent
  // for what is the same screen visit.
  const skipSectionTrackRef = useRef(false);
  const hasFocusedRef = useRef(false);

  useEffect(() => {
    const load = async () => {
      try {
        SecureStore.deleteItemAsync(LEGACY_CACHE_KEY).catch(() => {});
        const cached = await SecureStore.getItemAsync(CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          setData(parsed?.active ?? null);
          setMonthThemes(parsed);
          if (hasLayoutField(parsed?.active)) setSavedCozyLayout(parsed.active.layout);
          setLoading(false);
        }
        const response = await apiGet(COZY_HOME_PATH);
        const body = JSON.stringify(response);
        lastBodyRef.current = body;
        setData(response?.active ?? null);
        setMonthThemes(response);
        if (hasLayoutField(response?.active)) setActiveCozyLayout(response.active.layout);
        await SecureStore.setItemAsync(CACHE_KEY, body);
      } catch {} finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Refetch whenever the Cozy tab regains focus (tabs stay mounted), so a
  // change on Profile → Preferences — e.g. the personalized "I Saw This Book
  // and Thought of You" pick — shows right away, and when the app comes back
  // with Cozy on screen, so a new month's content arrives with its layout.
  // The first focus is the mount, which the effect above already loads.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const refetch = () => {
        apiGet(COZY_HOME_PATH)
          .then(async (response) => {
            if (cancelled) return;
            const body = JSON.stringify(response);
            if (body === lastBodyRef.current) return;
            lastBodyRef.current = body;
            skipSectionTrackRef.current = true;
            setData(response?.active ?? null);
            setMonthThemes(response);
            if (hasLayoutField(response?.active)) setActiveCozyLayout(response.active.layout);
            await SecureStore.setItemAsync(CACHE_KEY, body);
          })
          .catch(() => {});
      };
      if (hasFocusedRef.current) refetch();
      hasFocusedRef.current = true;
      const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refetch(); });
      return () => { cancelled = true; sub.remove(); };
    }, [])
  );

  // Off Shelf is a standalone endpoint (see plan). Kept in its own effect so it
  // can be folded into /cozy/home later in one spot if the backend prefers a
  // single payload. The server owns the on/off — we only render when enabled.
  useEffect(() => {
    const loadOffShelf = async () => {
      try {
        const response = await apiGet<OffShelfData>('/cozy/off-shelf');
        setOffShelf(response ?? null);
      } catch {}
    };
    loadOffShelf();
  }, []);

  // Fire one cozy_section_viewed per section that actually renders for this user.
  // Only fires once per data load (the data identity is the dep), so it's not
  // re-firing on every re-render. A focus refetch (see above) is not a new
  // visit, so it doesn't re-fire.
  useEffect(() => {
    if (skipSectionTrackRef.current) { skipSectionTrackRef.current = false; return; }
    if (!data?.sections) return;
    const sections = data.sections;
    if (sections.spotlight?.book) track('cozy_section_viewed', { section: 'spotlight' });
    if (sections.authorSpotlight) track('cozy_section_viewed', { section: 'mind' });
    if (sections.books && sections.books.length > 0) track('cozy_section_viewed', { section: 'books' });
    if (sections.visual && sections.visual.length > 0) track('cozy_section_viewed', { section: 'visual' });
    if (resolveLifestyleItems(sections).length > 0) track('cozy_section_viewed', { section: 'lifestyle' });
  }, [data]);

  // Mirrors the web handleItemClick — category drives the action
  const handleItemClick = (item: VisualItem) => {
    const category = item.category?.toLowerCase();

    if (category === 'recipe') { setActiveRecipe(item); return; }
    if (category === 'event') { router.push('/(tabs)/cozy/events' as any); return; }

    if (category === 'view') {
      const url = item.deepLink || item.affiliateLink;
      if (url) openLink(url);
      return;
    }

    if (category === 'watch') {
      setActiveMovie(item);
      setMovieSheetOpen(true);
      return;
    }

    if (category === 'playlist') {
      const url = item.spotifyLink || item.platforms?.[0]?.deepLink || item.deepLink || item.affiliateLink;
      if (url) openLink(url);
      return;
    }

    // Default: open best available link
    const url = item.platforms?.[0]?.deepLink || item.deepLink || item.affiliateLink;
    if (url) openLink(url);
  };

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  // PlayRoom months get The PlayRoom (the live month's switch, shared with
  // every screen); everything below is the classic page.
  if (layout === 'playroom') {
    return (
      <PlayRoomHome
        month={data}
        offShelfCount={offShelf?.enabled ? offShelf.books.length : 0}
      />
    );
  }

  const spotlightBook = data?.sections?.spotlight?.book ?? null;
  const books = data?.sections?.books ?? [];
  const bookOfMonth = data?.sections?.bookOfMonth ?? null;
  // The Book of the Month renders as its own featured card, so it's removed
  // from the shelf row BEFORE the daily slice — the slice can never drop it.
  const shelfBooks = bookOfMonth ? books.filter((b) => b.workId !== bookOfMonth.workId) : books;
  const visual = data?.sections?.visual ?? [];
  const lifestyle = data?.sections ? resolveLifestyleItems(data.sections) : [];
  // The server orders and caps the shelf row; no client-side slicing.
  const displayBooks = shelfBooks;
  const rowCardWidth = Math.floor((windowWidth - ROW_SIDE_PADDING * 2 - ROW_GAP * 2) / ROW_VISIBLE_CARDS);
  const authorSpotlight = data?.sections?.authorSpotlight ?? null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {activeRecipe && (
        <RecipeModal item={activeRecipe} onClose={() => setActiveRecipe(null)} />
      )}
      {activeMovie && (
        <MovieDetailSheet
          item={activeMovie}
          visible={movieSheetOpen}
          onClose={() => { setMovieSheetOpen(false); setTimeout(() => setActiveMovie(null), 350); }}
          onRatingUpdate={() => {}}
        />
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Between Covers</Text>
          <TouchableOpacity
            style={styles.archiveButton}
            onPress={() => router.push('/(tabs)/cozy/archive' as any)}
          >
            <Text style={styles.archiveButtonText}>← Last Month</Text>
          </TouchableOpacity>
        </View>

        {/* IRIS CARD */}
        <View style={styles.irisCardOuter}>
          <View style={styles.irisCardInner}>
            <TouchableOpacity
              style={styles.irisAvatarButton}
              onPress={() => router.push('/iris/chat?from=cozy' as any)}
            >
              <Image source={{ uri: IRIS_AVATAR }} style={styles.irisAvatar} />
            </TouchableOpacity>
            <View style={styles.irisText}>
              <Text style={styles.irisCardTitle}>Iris's Cozy Picks</Text>
              <Text style={styles.irisCardBody}>
                A fresh collection every month — comfort reads and cozy essentials for your perfect reading nook
              </Text>
            </View>
          </View>
        </View>

        {/* NEW RELEASES BUTTON */}
        <TouchableOpacity
          style={styles.newReleasesButton}
          activeOpacity={0.85}
          onPress={() => router.push('/(tabs)/cozy/new-releases' as any)}
        >
          <View style={styles.newReleasesText}>
            <Text style={styles.newReleasesEyebrow}>NEW RELEASES</Text>
            <Text style={styles.newReleasesTitle}>
              What's New{data?.monthLabel ? ` in ${data.monthLabel}` : ''}
            </Text>
            <Text style={styles.newReleasesSubtitle}>
              Browse this month's arrivals by genre
            </Text>
          </View>
          <View style={styles.newReleasesArrow}>
            <ArrowRight size={18} color="#fff" weight="bold" />
          </View>
        </TouchableOpacity>

        {/* THEME */}
        {data?.theme?.title && (
          <View style={styles.themeSection}>
            <Divider />
            <Text style={styles.themeLabel}>this month's theme</Text>
            <Text style={styles.themeTitle}>{data.theme.title}</Text>
            {data.theme.tagline && (
              <View style={styles.taglineRow}>
                <View style={styles.taglineLine} />
                <Text style={styles.tagline}>{data.theme.tagline}</Text>
                <View style={styles.taglineLine} />
              </View>
            )}
            <Divider />
          </View>
        )}

        {/* SPOTLIGHT */}
        {spotlightBook && (
          <View style={styles.section}>
            <SectionHeader title="Spotlight" />
            <Text style={styles.spotlightSubtitle}>I saw this and thought of you.</Text>
            <TouchableOpacity
              style={styles.spotlightCard}
              onPress={() => router.push(`/book?workId=${spotlightBook.workId}` as any)}
            >
              <Image source={{ uri: spotlightBook.coverUrl }} style={styles.spotlightCover} />
              <View style={styles.spotlightInfo}>
                {spotlightBook.genres && spotlightBook.genres.length > 0 && (
                  <View style={styles.genreRow}>
                    {spotlightBook.genres.slice(0, 2).map((g) => (
                      <View key={g} style={styles.genreTag}>
                        <Text style={styles.genreTagText}>{g}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={styles.spotlightTitle}>{spotlightBook.title}</Text>
                <Text style={styles.spotlightAuthor}>{spotlightBook.primaryAuthor}</Text>
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* MIND BEHIND THE MAGIC */}
        {authorSpotlight && data?.weekId && (
          <View style={styles.section}>
            <Divider />
            <SectionHeader title="The Mind Behind the Magic" />
            <Text style={styles.spotlightSubtitle}>
              The storyteller behind worlds you can't quite leave.
            </Text>
            <TouchableOpacity
              style={styles.mindCard}
              activeOpacity={0.85}
              onPress={() => router.push(`/(tabs)/cozy/author?weekId=${data.weekId}` as any)}
            >
              <View style={styles.mindHeader}>
                <Image source={{ uri: authorSpotlight.headshotUrl }} style={styles.mindHeadshot} />
                <View style={styles.mindHeaderText}>
                  <Text style={styles.mindName}>
                    {authorSpotlight.name}
                    <Text style={styles.mindType}>
                      {authorSpotlight.role === 'narrator' ? ', Narrator' : ', Author'}
                    </Text>
                  </Text>
                </View>
              </View>
              {authorSpotlight.quoteShort && (
                <Text style={styles.mindQuote}>"{authorSpotlight.quoteShort}"</Text>
              )}
              {authorSpotlight.bioShort && (
                <Text style={styles.mindBio}>{authorSpotlight.bioShort}</Text>
              )}
              <View style={styles.mindCtaRow}>
                <Text style={styles.mindCtaText}>Explore their work →</Text>
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* IRIS PICKS */}
        {(bookOfMonth || displayBooks.length > 0) && (
          <View style={styles.section}>
            <SectionHeader
              title="On Iris's Shelf"
              onViewAll={() => router.push('/(tabs)/cozy/books' as any)}
            />
            {bookOfMonth && <BookOfMonthCard book={bookOfMonth} />}
            {displayBooks.length > 0 && (
              <ScrollRow
                data={displayBooks}
                keyFor={(book, i) => book?.workId ?? String(i)}
                render={(book) => (
                  <SmallBookCard
                    book={book}
                    width={rowCardWidth}
                    onPress={() => router.push(`/book?workId=${book.workId}` as any)}
                  />
                )}
              />
            )}
          </View>
        )}

        {/* VISUAL ESCAPES */}
        {visual.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Visual Escapes"
              onViewAll={() => router.push('/(tabs)/cozy/media' as any)}
            />
            {/* Server order is kept, so an event listed first stays first. */}
            <ScrollRow
              data={visual}
              keyFor={(item, i) => item?.sk ?? String(i)}
              render={(item) => <ItemCard item={item} width={rowCardWidth} onPress={() => handleItemClick(item)} />}
            />
          </View>
        )}

        {/* COZY EXTRAS */}
        {lifestyle.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Cozy Extras"
              onViewAll={() => router.push('/(tabs)/cozy/items' as any)}
            />
            <ScrollRow
              data={lifestyle}
              keyFor={(item, i) => item?.sk ?? String(i)}
              render={(item) => <ItemCard item={item} width={rowCardWidth} onPress={() => handleItemClick(item)} />}
            />
          </View>
        )}

        {/* OFF SHELF */}
        {offShelf?.enabled && offShelf.books.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Off The Shelf"
              onViewAll={() => router.push('/(tabs)/cozy/off-shelf' as any)}
            />
            {/* /cozy/off-shelf returns every book (newest first); the home row
                shows the first OFF_SHELF_HOME_CAP and "View all" has the rest. */}
            <ScrollRow
              data={offShelf.books.slice(0, OFF_SHELF_HOME_CAP)}
              keyFor={(book, i) => book?.bookId ?? String(i)}
              render={(book) => <BookCard book={book} style={{ width: rowCardWidth }} />}
            />
          </View>
        )}

        <AffiliateDisclosure />

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F4F8' },
  scrollContent: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  headerTitle: { fontSize: 24, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48' },
  archiveButton: { borderWidth: 1, borderColor: '#ddd4c8', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 4 },
  archiveButtonText: { fontSize: 11, fontWeight: '300', color: '#9c8f7e', letterSpacing: 0.2 },
  irisCardOuter: { backgroundColor: '#A9C0D4', borderRadius: 20, padding: 14, marginBottom: spacing.md, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 3 },
  irisCardInner: { backgroundColor: '#fff', borderRadius: 16, padding: spacing.md, flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  irisAvatarButton: { width: 60, height: 60, borderRadius: 30, overflow: 'hidden', backgroundColor: '#F1F4F8', flexShrink: 0 },
  irisAvatar: { width: 60, height: 60, borderRadius: 30 },
  irisText: { flex: 1 },
  irisCardTitle: { fontSize: 17, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', marginBottom: 4 },
  irisCardBody: { fontSize: 12, fontWeight: '300', color: '#6A5969', lineHeight: 18 },
  // New Releases action button — navy filled, distinct from editorial cards
  newReleasesButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: '#18293F', borderRadius: 18, padding: 16, marginBottom: spacing.md, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 10, elevation: 3 },
  newReleasesText: { flex: 1 },
  newReleasesEyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: '#B11E45', marginBottom: 4 },
  newReleasesTitle: { fontSize: 22, fontFamily: 'Cormorant_700Bold_Italic', color: '#fff', lineHeight: 26 },
  newReleasesSubtitle: { fontSize: 12, fontWeight: '300', color: 'rgba(255,255,255,0.6)', marginTop: 4 },
  newReleasesArrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#B11E45', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  themeSection: { marginBottom: spacing.md },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.lg },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#e8e0d4' },
  dividerStar: { marginHorizontal: spacing.sm, color: '#C4A882', fontSize: 12 },
  themeLabel: { fontSize: 10, fontWeight: '300', letterSpacing: 2.2, textTransform: 'uppercase', color: '#b0a090', textAlign: 'center', marginBottom: 10 },
  themeTitle: { fontSize: 34, fontFamily: 'Cormorant_700Bold_Italic', color: '#2a1f18', textAlign: 'center', marginBottom: 14, lineHeight: 38 },
  taglineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: spacing.md, paddingHorizontal: 12 },
  taglineLine: { flex: 1, maxWidth: 44, height: 1, backgroundColor: '#e0d8cc' },
  tagline: { fontSize: 15, fontWeight: '300', fontStyle: 'italic', color: '#8a7c6e', textAlign: 'center', lineHeight: 22 },
  section: { marginBottom: spacing.lg },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { fontSize: 15, fontWeight: '400', letterSpacing: 1.6, textTransform: 'uppercase', color: '#7a6e62' },
  viewAll: { fontSize: 11, fontWeight: '300', color: '#9c8f7e', letterSpacing: 0.4 },
  spotlightSubtitle: { fontSize: 12, fontWeight: '300', fontStyle: 'italic', color: '#8a7c6e', marginBottom: 12 },
  spotlightCard: { width: '100%', backgroundColor: '#f0ede4', borderWidth: 1, borderColor: '#e0d8cc', borderRadius: 16, padding: 14, flexDirection: 'row', gap: 14, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  spotlightCover: { width: 80, height: 110, borderRadius: 10, backgroundColor: '#E6EAF0' },
  spotlightInfo: { flex: 1, justifyContent: 'center', paddingVertical: 4 },
  genreRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 },
  genreTag: { backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  genreTagText: { fontSize: 9, fontWeight: '700', color: '#6A5969', textTransform: 'uppercase', letterSpacing: 0.6 },
  spotlightTitle: { fontSize: 15, fontWeight: '500', color: '#0F2A48', lineHeight: 20, marginBottom: 4 },
  spotlightAuthor: { fontSize: 12, color: '#6A5969', fontWeight: '300' },
  rowContent: { paddingBottom: 4 }, // ScrollRow spaces cards with RowGap (ROW_GAP), not `gap`
  smallBookCard: { width: 120, flexShrink: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2, borderWidth: 1, borderColor: '#f0ede4' },
  smallBookCover: { width: '100%', height: 100, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E6EAF0' },
  smallBookCoverImage: { width: '100%', height: '100%' },
  smallBookTitle: { marginTop: 10, fontSize: 13, fontWeight: '400', color: '#0F2A48', lineHeight: 18 },
  smallBookAuthor: { fontSize: 11, color: '#6A5969', marginTop: 3, fontWeight: '300' },
  // Unified item card — same layout for both Visual Escapes and Cozy Lifestyle Picks
  itemCard: { width: 120, flexShrink: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2, borderWidth: 1, borderColor: '#f0ede4' },
  itemCover: { width: '100%', height: 100, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E6EAF0' },
  itemCoverImage: { width: '100%', height: '100%' },
  itemCategory: { marginTop: 8, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', color: '#9c8f7e' },
  itemTitle: { marginTop: 3, fontSize: 13, fontWeight: '400', color: '#0F2A48', lineHeight: 18 },
  // Recipe modal
  modalOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,42,72,0.5)', zIndex: 40 },
  recipeSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#FDFAF6', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%', zIndex: 50 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#D7E2E9', alignSelf: 'center', marginTop: 12 },
  sheetClose: { position: 'absolute', top: 16, right: 16, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(15,42,72,0.06)', alignItems: 'center', justifyContent: 'center' },
  sheetCloseText: { fontSize: 14, color: '#0F2A48', fontWeight: '600' },
  recipeContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  recipeImage: { marginHorizontal: -spacing.lg, marginBottom: spacing.md, aspectRatio: 16 / 9, overflow: 'hidden', borderRadius: 16 },
  recipeImageImg: { width: '100%', height: '100%' },
  recipeLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: '#A9C0D4', marginBottom: 6 },
  recipeTitle: { fontSize: 26, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', lineHeight: 32, marginBottom: spacing.md },
  recipeDivider: { height: 1, backgroundColor: 'rgba(15,42,72,0.08)', marginBottom: spacing.lg },
  recipeBody: { fontSize: 14, fontWeight: '300', color: '#3d352e', lineHeight: 25 },
  recipeEmpty: { fontSize: 14, fontStyle: 'italic', color: '#9c8f7e' },
  shopButton: { marginTop: spacing.lg, paddingVertical: 14, borderRadius: 999, backgroundColor: '#0F2A48', alignItems: 'center' },
  shopButtonText: { fontSize: 13, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  // Mind / Author spotlight card
  mindCard: { width: '100%', backgroundColor: '#FDF5F7', borderWidth: 1, borderColor: '#F0DCE2', borderRadius: 16, padding: 16, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  mindHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 },
  mindHeadshot: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#F0DCE2' },
  mindHeaderText: { flex: 1 },
  mindName: { fontSize: 18, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', lineHeight: 22 },
  mindType: { fontSize: 14, fontFamily: 'Cormorant_700Bold_Italic', color: '#8a7c6e', fontWeight: '400' },
  mindQuote: { fontSize: 13, fontStyle: 'italic', color: '#8a7c6e', lineHeight: 20, marginBottom: 10 },
  mindBio: { fontSize: 12, fontWeight: '300', color: '#3d352e', lineHeight: 19, marginBottom: 14 },
  mindCtaRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  mindCtaText: { fontSize: 12, fontWeight: '700', color: '#B83255', letterSpacing: 0.4 },
  // Promo code
  promoContainer: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fde8ed', borderRadius: 8, padding: 6, marginTop: 4 },
  promoText: { flex: 1 },
  promoLabel: { fontSize: 9, fontWeight: '700', color: '#B83255', letterSpacing: 0.6, textTransform: 'uppercase', lineHeight: 14 },
  promoCode: { fontSize: 12, fontWeight: '700', color: '#B83255' },
  promoCopyButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#B83255', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  promoCopyButtonActive: { backgroundColor: '#B83255' },
  promoCopyText: { fontSize: 10, fontWeight: '600', color: '#B83255' },
  promoCopyTextActive: { color: '#fff' },
});
