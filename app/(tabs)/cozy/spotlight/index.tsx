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
import { PR } from '../../../../lib/playroomPage';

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
// Looks like the other PlayRoom rooms (Newbies, Watch Me…): the wine room
// header, then the linen page with warm-white cards (lib/playroomPage PR).

// Same key Cozy home writes (cozy/index.tsx) — read here for first paint.
const CACHE_KEY = 'bc_cozy_cache_v2';

// Side margins: the same as the full page's content boxes (SpotlightContent),
// so every box on Beyond the Covers lines up.
const SIDE = spacing.lg;
const CARD_GAP = 12;
const PHOTO_RATIO = 5 / 4; // height / width
// Two lines of name + one line of category: the same on every card.
const NAME_HEIGHT = 44;
const TAGS_HEIGHT = 18;

type Month = { sections?: SpotlightSections | null };

export default function SpotlightScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { requireAccount } = useGuest();
  const params = useLocalSearchParams<{ month?: string }>();
  const monthKey = cozyMonthKey(params.month);
  // Light status-bar icons on the wine strip behind the status bar.
  useLightStatusBarWhileFocused();

  const [sections, setSections] = useState<SpotlightSections | null>(null);
  const [loading, setLoading] = useState(true);
  // True once /cozy/home answered for this page's month (not just the cache).
  const [freshLoaded, setFreshLoaded] = useState(false);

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
      {/* Plum behind the status bar, pinned while the header scrolls away. */}
      <PlayRoomStatusStrip height={insets.top} />
      <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xl }}>
        <RoomHeader
          name={tileLabel('talkDirtyToMe')}
          intro={ROOM_INTROS.talkDirtyToMe}
          monthKey={monthKey}
          showTheme={false}
          monthFromWeekId
          irisFrom="cozy/spotlight"
          style={{ marginBottom: 0 }}
        />

        {loading && !sections ? (
          <ActivityIndicator color={PR.rose} style={styles.spinner} />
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
// Coming Soon badge. No photo or placeholder.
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
          {tags.length > 0 && (
            <Text style={[styles.category, tags.length > 1 && styles.categoryPair]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {tags.join(' · ')}
            </Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

// The cards match the Newbies book cards (warm white, thin border, soft
// shadow), outlined in Pillow Talk's light pink.
const cardBase = {
  borderRadius: 16,
  borderWidth: 1,
  borderColor: PR.pinkBorder,
  backgroundColor: PR.card,
  shadowColor: '#0F2A48',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.07,
  shadowRadius: 8,
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PR.pageBg },
  spinner: { marginTop: spacing.xl },

  section: { paddingHorizontal: SIDE, marginTop: spacing.lg },
  sectionHead: { alignItems: 'center', marginBottom: spacing.md },
  // Like the rooms' "I Saw This Movie and Thought of You".
  sectionTitle: { fontSize: 22, lineHeight: 28, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center' },
  sectionLine: { width: '40%', height: StyleSheet.hairlineWidth * 2, backgroundColor: PR.cardBorder, marginTop: 6 },

  // A single card is centred, the same size as a pair.
  cardRow: { flexDirection: 'row', justifyContent: 'center', gap: CARD_GAP },
  card: { ...cardBase, overflow: 'hidden' },
  cardPhoto: { width: '100%', backgroundColor: PR.coverBg, overflow: 'hidden', borderTopLeftRadius: 15, borderTopRightRadius: 15 },
  cardText: { paddingHorizontal: 6, paddingTop: 10, paddingBottom: 12, alignItems: 'center' },
  cardNameBox: { height: NAME_HEIGHT, justifyContent: 'center' },
  cardName: { fontSize: 19, lineHeight: 22, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center', includeFontPadding: false },
  cardTags: { height: TAGS_HEIGHT, alignSelf: 'stretch', justifyContent: 'center', marginTop: 6 },
  // Plain text, no outline; two labels ("Indie · Newbie Author") sit tighter
  // so they stay on one line on small phones.
  category: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: PR.rose, textAlign: 'center' },
  categoryPair: { fontSize: 9, letterSpacing: 0.2 },
  // The Coming Soon badge.
  tag: { borderWidth: 1, borderColor: PR.rose, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: PR.rose },

  soonCard: { ...cardBase, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  soonText: { fontSize: 15, lineHeight: 22, fontStyle: 'italic', color: PR.bodyStrong, textAlign: 'center' },

  suggestSection: { marginTop: spacing.xl },
  // The blush box (heading 13.3:1, body 5.4:1 on it; the button keeps its own fill).
  suggestCard: { ...cardBase, backgroundColor: PR.blush, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, alignItems: 'center' },
  // Bold italic raspberry serif, like "A Little Something About" (4.5:1 on blush).
  suggestTitle: { fontSize: 22, lineHeight: 28, color: PR.rose, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center' },
  suggestBody: { fontSize: 15, lineHeight: 22, fontStyle: 'italic', color: PR.bodyStrong, textAlign: 'center', marginTop: spacing.sm },
  suggestButton: { marginTop: spacing.md, borderRadius: 999, backgroundColor: PR.rose, paddingHorizontal: 26, paddingVertical: 10 },
  suggestButtonText: { fontSize: 14, fontWeight: '700', letterSpacing: 0.6, color: PR.onRose },
});
