import { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { apiGet } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { spacing } from '../../../../lib/theme';
import { cozyMonthKey, setMonthThemes } from '../../../../lib/cozyLayout';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import {
  indieSpotlightsOf, indieLabelTexts,
  type AuthorSpotlight, type IndieSpotlight, type SpotlightSections,
} from '../../../../lib/spotlights';
import RoomHeader, { PlayRoomStatusStrip, ROOM_INTROS } from '../../../../components/playroom/RoomHeader';
import FloatingBackButton from '../../../../components/FloatingBackButton';
import SpotlightContent from '../../../../components/spotlight/SpotlightContent';
import { tileLabel } from '../../../../components/playroom/tiles';
import {
  PLAYROOM_BACKGROUND_URL, WINE, CHAMPAGNE, ROSE_GOLD, GOLD, TILE_FILL, CARD_BORDER,
  FONT_CAPS, FONT_TILE, FONT_BODY, FONT_THEME,
} from '../../../../components/playroom/playroomStyle';

// Beyond the Covers: the PlayRoom's Spotlight page (from its tile).
// - Exactly one person featured (main plus Indie & Newbie): their full page
//   is shown right here (SpotlightContent, the same as the author page).
// - Two or more: cards only, in order: this month's Author or Narrator
//   Spotlight, then the Indie & Newbie Authors (0–2). Every card is the same
//   size; tapping one opens that person's page.
// - No one this month: both sections show a Coming Soon card (only once
//   /cozy/home has answered: not from the cache, not after a failed load).
//   Last month's page just hides empty sections.
// "Who Are We Sleeping On?" is always last. month=previous → last month.

// Same key Cozy home writes (cozy/index.tsx) — read here for first paint.
const CACHE_KEY = 'bc_cozy_cache_v2';

const SIDE = spacing.md;
const CARD_GAP = 12;
const PHOTO_RATIO = 5 / 4; // height / width
// Two lines of name + up to two rows of tags: the same on every card.
const NAME_HEIGHT = 44;
const TAGS_HEIGHT = 48;

type Month = { sections?: SpotlightSections | null };

export default function SpotlightScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { requireAccount } = useGuest();
  const params = useLocalSearchParams<{ month?: string }>();
  const monthKey = cozyMonthKey(params.month);
  // Wine page: light status-bar icons.
  useLightStatusBarWhileFocused();

  const [sections, setSections] = useState<SpotlightSections | null>(null);
  const [loading, setLoading] = useState(true);
  // True once /cozy/home answered for this page's month (not just the cache).
  const [freshLoaded, setFreshLoaded] = useState(false);
  const [backgroundFailed, setBackgroundFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        // The cache only holds this month.
        const cached = monthKey === 'active' ? await SecureStore.getItemAsync(CACHE_KEY) : null;
        if (cached && !cancelled) {
          const s = JSON.parse(cached)?.active?.sections ?? null;
          if (s) { setSections(s); setLoading(false); }
        }
      } catch {}
      try {
        const response = await apiGet<{ active?: Month; previous?: Month }>('/cozy/home');
        setMonthThemes(response);
        const fresh = response?.[monthKey]?.sections;
        if (!cancelled) {
          setSections(fresh ?? {});
          setFreshLoaded(true);
        }
      } catch {
        // Nothing to show but the suggestion card, which needs no data.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [monthKey]);

  const main = sections?.authorSpotlight ?? null;
  const indie = indieSpotlightsOf(sections);
  const showComingSoon = monthKey === 'active' && freshLoaded && !main && indie.length === 0;
  // Exactly one person: their full page, no card and no extra tap.
  const only = (main ? 1 : 0) + indie.length === 1
    ? (main ? { spotlight: main, indie: false } : { spotlight: indie[0], indie: true })
    : null;
  const cardWidth = Math.floor((width - SIDE * 2 - CARD_GAP) / 2);

  const openAuthor = (id: string) =>
    router.push(`/(tabs)/cozy/author?id=${encodeURIComponent(id)}&month=${monthKey}` as any);

  const openSuggest = () => {
    if (!requireAccount('submission', { source: 'submissions' })) router.push('/submissions/author' as never);
  };

  return (
    <View style={styles.container}>
      {!backgroundFailed && (
        <Image
          source={{ uri: PLAYROOM_BACKGROUND_URL }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={250}
          onError={() => setBackgroundFailed(true)}
          accessible={false}
        />
      )}
      {/* Plum behind the status bar, pinned while the header scrolls away. */}
      <PlayRoomStatusStrip height={insets.top} />
      <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xl }}>
        <RoomHeader
          name={tileLabel('talkDirtyToMe')}
          intro={ROOM_INTROS.talkDirtyToMe}
          monthKey={monthKey}
          irisFrom="cozy/spotlight"
          style={{ marginBottom: 0 }}
        />

        {loading && !sections ? (
          <ActivityIndicator color={CHAMPAGNE} style={styles.spinner} />
        ) : only ? (
          <>
            <SpotlightContent spotlight={only.spotlight} indie={only.indie} playroom />
            <SuggestCard onPress={openSuggest} />
          </>
        ) : (
          <>
            {!main && showComingSoon && (
              <ComingSoon
                title="Author & Narrator Spotlight"
                text="Someone special is stepping out from behind the pages. Check back soon."
              />
            )}
            {main && (
              <View style={styles.section}>
                <SectionTitle>{main.role === 'narrator' ? 'Narrator Spotlight' : 'Author Spotlight'}</SectionTitle>
                <View style={styles.cardRow}>
                  <AuthorCard spotlight={main} tags={[main.role === 'narrator' ? 'Narrator' : 'Author']} width={cardWidth} onPress={() => openAuthor(main.id)} />
                </View>
              </View>
            )}

            {indie.length === 0 && showComingSoon && (
              <ComingSoon
                title="Indie & Newbie Authors"
                text="Fresh voices and hidden gems are on their way."
              />
            )}
            {indie.length > 0 && (
              <View style={styles.section}>
                <SectionTitle>{'Indie & Newbie Authors'}</SectionTitle>
                <View style={styles.cardRow}>
                  {indie.map((s: IndieSpotlight) => (
                    <AuthorCard key={s.id} spotlight={s} tags={indieLabelTexts(s.labels)} width={cardWidth} onPress={() => openAuthor(s.id)} />
                  ))}
                </View>
              </View>
            )}

            <SuggestCard onPress={openSuggest} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

// "Who Are We Sleeping On?": always last on the page.
function SuggestCard({ onPress }: { onPress: () => void }) {
  return (
    <View style={[styles.section, styles.suggestSection]}>
      <View style={styles.suggestCard}>
        <Text style={styles.suggestTitle}>Who Are We Sleeping On? 👀</Text>
        <Text style={styles.suggestBody}>
          Know an author or narrator we should have on our radar? Whether they&apos;re an undiscovered gem, a fresh new voice, a personal favorite, or even YOU — put us on!
        </Text>
        <TouchableOpacity style={styles.suggestButton} activeOpacity={0.85} onPress={onPress} accessibilityRole="button">
          <Text style={styles.suggestButtonText}>Put Us On</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{children}</Text>
      <View style={styles.sectionLine} accessible={false} />
    </View>
  );
}

// An empty section this month: its heading, then a card (not tappable) with a
// Coming Soon badge like the author labels. No photo or placeholder.
function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.section}>
      <SectionTitle>{title}</SectionTitle>
      <View style={styles.soonCard}>
        <View style={styles.tag}>
          <Text style={styles.tagText}>Coming Soon</Text>
        </View>
        <Text style={styles.soonText}>{text}</Text>
      </View>
    </View>
  );
}

function AuthorCard({ spotlight, tags, width, onPress }: {
  spotlight: AuthorSpotlight;
  tags: string[];
  width: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, { width }]}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[spotlight.name, ...tags].join(', ')}
    >
      <View style={[styles.cardPhoto, { height: Math.round(width * PHOTO_RATIO) }]}>
        {!!spotlight.headshotUrl && (
          <Image source={{ uri: spotlight.headshotUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={200} accessible={false} />
        )}
      </View>
      <View style={styles.cardText}>
        <View style={styles.cardNameBox}>
          <Text style={styles.cardName} numberOfLines={2}>{spotlight.name}</Text>
        </View>
        <View style={styles.cardTags}>
          {tags.map((t) => (
            <View key={t} style={styles.tag}>
              <Text style={styles.tagText} numberOfLines={1}>{t}</Text>
            </View>
          ))}
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Text over the background photo gets a soft shadow so it stays readable.
const shadow = { textShadowColor: 'rgba(20,4,10,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WINE },
  spinner: { marginTop: spacing.xl },

  section: { paddingHorizontal: SIDE, marginTop: spacing.lg },
  sectionHead: { alignItems: 'center', marginBottom: spacing.md },
  sectionTitle: { ...shadow, fontSize: 26, lineHeight: 32, color: CHAMPAGNE, fontFamily: FONT_TILE, textAlign: 'center' },
  sectionLine: { width: '40%', height: StyleSheet.hairlineWidth * 2, backgroundColor: GOLD, opacity: 0.9, marginTop: 6 },

  // A single card is centred, the same size as a pair.
  cardRow: { flexDirection: 'row', justifyContent: 'center', gap: CARD_GAP },
  card: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: TILE_FILL },
  cardPhoto: { width: '100%', backgroundColor: '#5C1F33' },
  cardText: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 12, alignItems: 'center' },
  cardNameBox: { height: NAME_HEIGHT, justifyContent: 'center' },
  cardName: { fontSize: 19, lineHeight: 22, color: CHAMPAGNE, fontFamily: FONT_TILE, textAlign: 'center', includeFontPadding: false },
  cardTags: { height: TAGS_HEIGHT, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center', gap: 6, marginTop: 6 },
  tag: { borderWidth: 1, borderColor: ROSE_GOLD, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 10, letterSpacing: 1.5, textTransform: 'uppercase', color: ROSE_GOLD, fontFamily: FONT_BODY },

  soonCard: { borderRadius: 16, borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: TILE_FILL, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  soonText: { fontSize: 16, lineHeight: 22, color: CHAMPAGNE, fontFamily: FONT_THEME, textAlign: 'center' },

  suggestSection: { marginTop: spacing.xl },
  suggestCard: { borderRadius: 16, borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: TILE_FILL, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, alignItems: 'center' },
  suggestTitle: { fontSize: 24, lineHeight: 30, color: CHAMPAGNE, fontFamily: FONT_TILE, textAlign: 'center' },
  suggestBody: { fontSize: 16, lineHeight: 22, color: CHAMPAGNE, fontFamily: FONT_THEME, textAlign: 'center', marginTop: spacing.sm },
  suggestButton: { marginTop: spacing.md, borderRadius: 999, backgroundColor: ROSE_GOLD, paddingHorizontal: 26, paddingVertical: 10 },
  suggestButtonText: { fontSize: 15, letterSpacing: 1.5, color: WINE, fontFamily: FONT_CAPS },
});
