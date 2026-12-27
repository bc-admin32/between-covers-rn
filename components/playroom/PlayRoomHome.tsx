import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useLightStatusBarWhileFocused } from '../../lib/statusBarTone';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeartStraight } from '../icons';
import { spacing } from '../../lib/theme';
import { track } from '../../lib/analytics';
import { resolveTiles, newbiesLabel, monthNameFromLabel, type TileKey } from '../../lib/cozyLayout';
import { monthEvents } from '../../lib/cozyEvents';
import { prefetchCozyFull } from '../../lib/cozyFull';
import { prefetchLounge } from '../../lib/loungeCache';
import FloatingBackButton from '../FloatingBackButton';
import EventCard from './EventCard';
import { PLAYROOM_TILES, TILE_IMAGE_BASE } from './tiles';
import {
  PLAYROOM_BACKGROUND_URL, IRIS_AVATAR_URL, WINE, CHAMPAGNE, ROSE_GOLD, GOLD,
  TILE_FILL, CARD_BORDER, FONT_SCRIPT, FONT_CAPS, FONT_THEME, FONT_TILE, FONT_BODY,
} from './playroomStyle';

// The PlayRoom: the Cozy tab's page in "playroom" months. It shows the month
// from /cozy/home (active, or previous for the archive). The tiles open the
// existing Cozy pages, which take the tile's name and look from the same
// layout switch (lib/playroomPage.ts).

type AnyItem = { category?: string };

export type PlayRoomMonth = {
  weekId?: string;
  monthLabel?: string;
  theme?: { title?: string; tagline?: string } | null;
  tiles?: unknown;
  sections?: {
    spotlight?: { book?: unknown } | null;
    bookOfMonth?: unknown;
    books?: unknown[];
    visual?: AnyItem[];
    events?: unknown[];
    enhancements?: unknown[];
    ENHANCEMENTS?: unknown[];
    LIFESTYLE?: unknown[];
    lifestyle?: unknown[];
    items?: unknown[];
    authorSpotlight?: unknown;
  } | null;
};

const TILE_GAP = 12;
const SIDE = spacing.md;
// Tile height (unchanged): what a 42%-wide photo at the 720 x 500 shape needs.
// The text column starts at that same 42% mark.
const PHOTO_SHARE = 0.42;
const PHOTO_RATIO = 720 / 500;
// The photo runs under the text: 60% of the card from the left, filling the
// height (about 1.43x, trimming ~15% top and bottom). The tile fill fades in
// over it from 25% to 55% of the tile, so there's no line between photo and text.
const PHOTO_COVER_SHARE = 0.6;
const FADE_START = 0.25;
const FADE_MID = 0.4; // 60% opaque here
const FADE_END = 0.55;

// Iris's circle: 92pt ring with a 1.5pt border and 3pt padding.
const IRIS_RING = 92;
const IRIS_INNER = IRIS_RING - 2 * (1.5 + 3);

// Same lookup the classic Cozy page uses for Cozy Extras.
function lifestyleCount(s: NonNullable<PlayRoomMonth['sections']>): number {
  const lists = [s.LIFESTYLE, s.lifestyle, s.enhancements, s.ENHANCEMENTS, s.items].filter(Array.isArray) as unknown[][];
  return lists.reduce((best, cur) => Math.max(best, cur.length), 0);
}

// "2026-10" from "week-2026-10-01".
function monthFromWeekId(weekId?: string): string | null {
  const m = /(\d{4}-\d{2})-\d{2}$/.exec(weekId ?? '');
  return m ? m[1] : null;
}

// Tile photos that failed to load this launch (same idea, per tile).
const tilePhotosMissing = new Set<TileKey>();

export default function PlayRoomHome({ month, offShelfCount = 0, isArchive = false }: {
  month: PlayRoomMonth | null;
  // Books in Keep Me Guessing (Off The Shelf) — 0 when it's switched off.
  offShelfCount?: number;
  // Last month, opened from "← Last Month".
  isArchive?: boolean;
}) {
  const router = useRouter();
  // Wine page: light status-bar icons.
  useLightStatusBarWhileFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = width - SIDE * 2;
  const photoWidth = Math.round(cardWidth * PHOTO_SHARE);
  const tileHeight = Math.round(photoWidth / PHOTO_RATIO);
  const coverWidth = Math.round(cardWidth * PHOTO_COVER_SHARE);
  // Until the background is uploaded (or if it fails to load), the page is WINE.
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  const [failedTilePhotos, setFailedTilePhotos] = useState<ReadonlySet<TileKey>>(() => new Set(tilePhotosMissing));
  const onTilePhotoError = (key: TileKey) => {
    tilePhotosMissing.add(key);
    setFailedTilePhotos(new Set(tilePhotosMissing));
  };

  // Start loading the tile pages' full month (Watch Me) and Pillow Talk now, so
  // they're ready — or on their way — by the time a tile is tapped.
  useEffect(() => { prefetchCozyFull(); prefetchLounge(); }, []);

  const sections = month?.sections ?? {};
  const tiles = resolveTiles(month?.tiles);
  const monthKey = isArchive ? 'previous' : 'active';
  const events = monthEvents(sections);
  const monthName = monthNameFromLabel(month?.monthLabel);
  const label = (key: TileKey, fallback: string) => (key === 'newbies' ? newbiesLabel(month?.monthLabel) : fallback);

  // A switched-on tile with nothing behind it is hidden. Pillow Talk is this
  // week's Lounge and Keep Me Guessing isn't monthly, so last month leaves
  // them out. Beyond the Covers always has its suggestion card, so it shows
  // whenever it's switched on.
  const hasContent: Record<TileKey, boolean> = {
    betweenTheSheets:
      !!sections.bookOfMonth || (sections.books?.length ?? 0) > 0 || !!sections.spotlight?.book
      || (!isArchive && offShelfCount > 0),
    watchMe: (sections.visual ?? []).some((v) => v?.category?.toLowerCase() !== 'event'),
    aftercare: lifestyleCount(sections) > 0 || events.length > 0,
    talkDirtyToMe: true,
    pillowTalk: !isArchive,
    newbies: true,
  };

  const visibleTiles = PLAYROOM_TILES.filter((t) => tiles[t.key] && hasContent[t.key]);

  const openTile = (key: TileKey) => {
    track('playroom_tile_opened', { tile: key });
    switch (key) {
      case 'betweenTheSheets':
        router.push(`/(tabs)/cozy/books?month=${monthKey}` as any); return;
      case 'watchMe':
        router.push(`/(tabs)/cozy/media?month=${monthKey}` as any); return;
      case 'aftercare':
        router.push(`/(tabs)/cozy/items?month=${monthKey}` as any); return;
      case 'talkDirtyToMe':
        router.push(`/(tabs)/cozy/spotlight?month=${monthKey}` as any); return;
      case 'pillowTalk':
        // from=playroom: Pillow Talk shows a back button to the PlayRoom.
        router.navigate('/(tabs)/lounge?from=playroom' as any); return;
      case 'newbies': {
        const m = isArchive ? monthFromWeekId(month?.weekId) : null;
        router.push(`/(tabs)/cozy/new-releases${m ? `?month=${m}` : ''}` as any); return;
      }
    }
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
      {/* Last month: back stays on screen while the page scrolls; it sits on
          the header's backSpot (header paddingTop = spacing.md, left = SIDE). */}
      {isArchive && (
        <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" offsetTop={spacing.md} style={{ left: SIDE }} />
      )}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top }]}
      >

        {/* HEADER */}
        <View style={styles.header}>
          {isArchive ? (
            // The back button floats over this spot (below) so it stays on
            // screen while last month's page scrolls.
            <View style={styles.backSpot} accessible={false} />
          ) : (
            <TouchableOpacity style={styles.archiveButton} onPress={() => router.push('/(tabs)/cozy/archive' as any)}>
              <Text style={styles.archiveButtonText}>← Last Month</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.brand}>Between Covers</Text>
          <View style={styles.divider} accessible={false}>
            <View style={styles.dividerLine} />
            <HeartStraight size={10} color={ROSE_GOLD} weight="regular" />
            <View style={styles.dividerLine} />
          </View>
          <Text style={styles.heading} accessibilityRole="header">The PlayRoom</Text>
          {isArchive && <Text style={styles.archiveLabel}>Last Month</Text>}
        </View>

        {!month ? (
          <Text style={styles.empty}>{isArchive ? 'No previous month available yet.' : 'Nothing here yet — check back soon.'}</Text>
        ) : (
          <>
            {/* IRIS + THEME BANNER */}
            {!!month.theme?.title && (
              <View style={styles.themeRow}>
                {/* Tapping Iris opens a chat with her. */}
                <TouchableOpacity
                  style={styles.irisRing}
                  activeOpacity={0.85}
                  onPress={() => router.push('/iris/chat?from=playroom' as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Chat with Iris"
                >
                  {/* Square avatar in a round frame: shown whole, no extra zoom. */}
                  <Image
                    source={{ uri: IRIS_AVATAR_URL }}
                    style={styles.irisImage}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    accessibilityLabel="Iris"
                  />
                </TouchableOpacity>
                {/* No frame: a thin gold line above and below the theme. */}
                <View style={styles.themeBlock}>
                  <View style={styles.themeLine} accessible={false} />
                  <View style={styles.themeText}>
                    {!!monthName && <Text style={styles.themeMonth}>{monthName}</Text>}
                    <Text style={styles.themeTitle}>{month.theme.title}</Text>
                    {!!month.theme.tagline && <Text style={styles.themeTagline}>{month.theme.tagline}</Text>}
                  </View>
                  <View style={styles.themeLine} accessible={false} />
                </View>
              </View>
            )}

            {/* EVENTS — this month only; last month's are on its Self Care page */}
            {!isArchive && events.map((e, i) => (
              <EventCard key={e.eventId ?? e.sk ?? `${e.title}-${i}`} event={e} variant="playroom" />
            ))}

            {/* TILES — one wide card per row: photo from the left fading into the fill, title + description right */}
            <View style={styles.tileList}>
              {visibleTiles.map((t) => {
                const tileLabel = label(t.key, t.label);
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[styles.tile, { height: tileHeight }]}
                    activeOpacity={0.85}
                    onPress={() => openTile(t.key)}
                    accessibilityRole="button"
                    accessibilityLabel={tileLabel}
                    accessibilityHint={t.description}
                  >
                    <View style={[styles.tilePhoto, { width: coverWidth, backgroundColor: t.placeholder }]}>
                      {!failedTilePhotos.has(t.key) && (
                        // Kept in memory only, so a replaced photo shows up
                        // on the next app launch.
                        <Image
                          source={{ uri: TILE_IMAGE_BASE + t.file }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          cachePolicy="memory"
                          transition={200}
                          onError={() => onTilePhotoError(t.key)}
                          accessible={false}
                        />
                      )}
                    </View>
                    {/* The fill fades in over the photo. */}
                    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                      <Defs>
                        <LinearGradient id={`fade-${t.key}`} x1="0" y1="0" x2="1" y2="0">
                          <Stop offset={FADE_START} stopColor={TILE_FILL} stopOpacity={0} />
                          <Stop offset={FADE_MID} stopColor={TILE_FILL} stopOpacity={0.6} />
                          <Stop offset={FADE_END} stopColor={TILE_FILL} stopOpacity={1} />
                        </LinearGradient>
                      </Defs>
                      <Rect width="100%" height="100%" fill={`url(#fade-${t.key})`} />
                    </Svg>
                    <View style={[styles.tileText, { left: photoWidth }]}>
                      <Text style={styles.tileTitle} numberOfLines={2}>{tileLabel}</Text>
                      {/* One line on every phone: shrinks a little only when it
                          wouldn't fit (AUTHORS & NARRATORS on 360pt-wide phones). */}
                      <Text style={styles.tileDescription} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t.description}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
      {/* Solid strip behind the status bar so content doesn't scroll under it. */}
      <View pointerEvents="none" style={[styles.statusBacking, { height: insets.top }]} />
    </View>
  );
}

// Text over the background photo gets a soft shadow so it stays readable.
const shadow = { textShadowColor: 'rgba(20,4,10,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WINE },
  scrollContent: { paddingBottom: spacing.xl },
  statusBacking: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: WINE },

  header: { alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.md, paddingHorizontal: SIDE },
  backSpot: { alignSelf: 'flex-start', width: 36, height: 36 },
  archiveButton: { alignSelf: 'flex-end', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: 'rgba(58,10,26,0.4)' },
  archiveButtonText: { fontSize: 13, letterSpacing: 1, color: CHAMPAGNE, fontFamily: FONT_CAPS },
  brand: { ...shadow, fontSize: 13, letterSpacing: 5, textTransform: 'uppercase', color: ROSE_GOLD, fontFamily: FONT_CAPS, marginTop: spacing.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '70%', marginTop: 6 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: ROSE_GOLD, opacity: 0.8 },
  // Script swashes reach past the glyph box; the padding stops Android clipping them.
  heading: { ...shadow, fontSize: 56, lineHeight: 76, color: CHAMPAGNE, fontFamily: FONT_SCRIPT, textAlign: 'center', paddingHorizontal: 16 },
  archiveLabel: { ...shadow, fontSize: 12, letterSpacing: 4, textTransform: 'uppercase', color: ROSE_GOLD, fontFamily: FONT_CAPS },

  themeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SIDE, marginBottom: spacing.lg },
  irisRing: { width: IRIS_RING, height: IRIS_RING, borderRadius: IRIS_RING / 2, padding: 3, borderWidth: 1.5, borderColor: ROSE_GOLD },
  irisImage: { width: '100%', height: '100%', borderRadius: IRIS_INNER / 2 },
  themeBlock: { flex: 1 },
  themeLine: { height: StyleSheet.hairlineWidth * 2, backgroundColor: GOLD, opacity: 0.9 },
  themeText: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4 },
  themeMonth: { ...shadow, fontSize: 12, letterSpacing: 5, textTransform: 'uppercase', color: CHAMPAGNE, fontFamily: FONT_BODY },
  themeTitle: { ...shadow, fontSize: 35, lineHeight: 41, color: CHAMPAGNE, fontFamily: FONT_THEME, textAlign: 'center', marginTop: 2 },
  themeTagline: { ...shadow, fontSize: 12, lineHeight: 17, letterSpacing: 1, textTransform: 'uppercase', color: CHAMPAGNE, fontFamily: FONT_BODY, textAlign: 'center', marginTop: 4 },

  tileList: { paddingHorizontal: SIDE, gap: TILE_GAP, marginTop: spacing.sm },
  tile: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: TILE_FILL },
  tilePhoto: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  // Same text column as before, now over the fill.
  tileText: { position: 'absolute', top: 0, bottom: 0, right: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, gap: 4 },
  // One size on every tile: 19pt fits "Between the Sheets" and "September's
  // Newbies" on one line down to 360pt-wide phones.
  tileTitle: { ...shadow, fontSize: 19, lineHeight: 22, color: CHAMPAGNE, fontFamily: FONT_TILE, textAlign: 'center', includeFontPadding: false },
  tileDescription: { ...shadow, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: CHAMPAGNE, fontFamily: FONT_BODY, textAlign: 'center', opacity: 0.9, includeFontPadding: false },

  empty: { ...shadow, textAlign: 'center', color: CHAMPAGNE, fontFamily: 'Nunito_400Regular', marginTop: spacing.xl, paddingHorizontal: spacing.lg },
});
