import { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Linking, Share,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Export } from '../../../../components/icons';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import * as SecureStore from 'expo-secure-store';
import { apiGet } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { spacing, colors } from '../../../../lib/theme';
import { cozyMonthKey, setMonthThemes } from '../../../../lib/cozyLayout';
import { usePlayroom } from '../../../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import {
  findSpotlight, indieLabelTexts, hasText, isShareableSpotlightId, spotlightShareUrl,
  ownBooksOf, ownBookBadge, safeWebLink,
  type AuthorSpotlight, type IndieSpotlight, type SpotlightSections,
} from '../../../../lib/spotlights';
import RoomHeader, { PlayRoomStatusStrip, ROOM_INTROS } from '../../../../components/playroom/RoomHeader';
import FloatingBackButton from '../../../../components/FloatingBackButton';
import { tileLabel } from '../../../../components/playroom/tiles';
import {
  PLAYROOM_BACKGROUND_URL, WINE, CHAMPAGNE, ROSE_GOLD, GOLD, TILE_FILL, CARD_BORDER,
  FONT_CAPS, FONT_TILE, FONT_BODY, FONT_THEME,
} from '../../../../components/playroom/playroomStyle';

// One spotlight's page. With `id` (from the Beyond the Covers Spotlight page)
// it shows that spotlight: this month's Author/Narrator Spotlight or one of
// the Indie & Newbie Authors. With no id it shows the main spotlight, as the
// Mind Behind the Magic card always has. PlayRoom months use the PlayRoom's
// wine look; Classic months look as before.

// Same key Cozy home writes (cozy/index.tsx) — read here for first paint.
const CACHE_KEY = 'bc_cozy_cache_v2';

type Month = { sections?: SpotlightSections | null };

// The spotlight a link asks for, from one month's sections.
function pick(sections: SpotlightSections | null | undefined, id: string | undefined) {
  if (id) return findSpotlight(sections, id);
  const main = sections?.authorSpotlight;
  return main ? { spotlight: main, indie: false } : null;
}

async function openLink(url: string) {
  // Linking.openURL hands off to the OS, which picks the installed app
  // (Spotify, YouTube, Instagram, …) when available and falls back to
  // Safari otherwise. WebBrowser.openBrowserAsync chokes on Spotify's
  // redirect chain and similar deep-linkable services.
  Linking.openURL(url).catch(() => {});
}

function formatEndDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function PromoCode({ code, playroom }: { code: string; playroom: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={[styles.promoContainer, playroom && wr.promoContainer]}>
      <View style={styles.promoText}>
        <Text style={[styles.promoLabel, playroom && wr.rose]}>Use code</Text>
        <Text style={[styles.promoCode, playroom && wr.rose]} numberOfLines={1}>{code}</Text>
      </View>
      <TouchableOpacity
        style={[styles.promoCopyButton, playroom && wr.promoCopyButton, copied && (playroom ? wr.promoCopyButtonActive : styles.promoCopyButtonActive)]}
        onPress={() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }}
      >
        <Text style={[styles.promoCopyText, playroom && wr.rose, copied && (playroom ? wr.onRose : styles.promoCopyTextActive)]}>
          {copied ? 'Copied!' : 'Copy'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function Divider({ label, playroom }: { label: string; playroom: boolean }) {
  return (
    <View style={styles.swmDivider}>
      <View style={[styles.swmDividerLine, playroom && wr.goldLine]} />
      <Text style={[styles.swmDividerText, playroom && wr.eyebrow]}>{label}</Text>
      <View style={[styles.swmDividerLine, playroom && wr.goldLine]} />
    </View>
  );
}

export default function AuthorDetailScreen() {
  const router = useRouter();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  // PlayRoom months make this a Beyond the Covers page. month=previous → last
  // month (from the archive).
  const playroom = usePlayroom();
  const params = useLocalSearchParams<{ weekId?: string; month?: string; id?: string }>();
  const monthKey = cozyMonthKey(params.month);
  const id = typeof params.id === 'string' && params.id ? params.id : undefined;
  // From the Spotlight page (id), back goes there; otherwise to the room/Cozy.
  const backLabel = id && playroom
    ? `← Back to ${tileLabel('talkDirtyToMe')}`
    : playroom ? '← Back to The PlayRoom' : '← Back to Cozy';
  const socialIconColor = playroom ? CHAMPAGNE : '#0F2A48';

  const [spotlight, setSpotlight] = useState<AuthorSpotlight | IndieSpotlight | null>(null);
  const [isIndie, setIsIndie] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  // Light status-bar icons on the wine PlayRoom page. Classic keeps the app's
  // dark icons.
  useLightStatusBarWhileFocused(playroom);

  useEffect(() => {
    const load = async () => {
      let haveData = false;
      try {
        // The cache only holds this month.
        const cached = monthKey === 'active' ? await SecureStore.getItemAsync(CACHE_KEY) : null;
        if (cached) {
          const found = pick(JSON.parse(cached)?.active?.sections, id);
          if (found) {
            setSpotlight(found.spotlight);
            setIsIndie(found.indie);
            haveData = true;
            setLoading(false);
          }
        }
        const response = await apiGet<{ active?: Month; previous?: Month }>('/cozy/home');
        setMonthThemes(response);
        const fresh = pick(response?.[monthKey]?.sections, id);
        if (fresh) {
          setSpotlight(fresh.spotlight);
          setIsIndie(fresh.indie);
          haveData = true;
        } else if (!haveData) {
          setError(true);
        }
      } catch {
        if (!haveData) setError(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [monthKey, id]);

  // The PlayRoom background behind every state of the page.
  const background = playroom && !backgroundFailed ? (
    <Image
      source={{ uri: PLAYROOM_BACKGROUND_URL }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={250}
      onError={() => setBackgroundFailed(true)}
      accessible={false}
    />
  ) : null;

  if (loading && !spotlight) {
    return (
      <View style={[styles.container, playroom && wr.page, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center' }]}>
        {background}
        <ActivityIndicator color={playroom ? CHAMPAGNE : colors.primary} />
      </View>
    );
  }

  if (error || !spotlight) {
    return (
      <View style={[styles.container, playroom && wr.page, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl }]}>
        {background}
        <Text style={[styles.errorText, playroom && wr.body]}>Spotlight not available</Text>
        <TouchableOpacity style={[styles.backButton, playroom && wr.outline]} onPress={() => router.back()}>
          <Text style={[styles.backButtonText, playroom && wr.body]}>{backLabel}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const indie = isIndie ? (spotlight as IndieSpotlight) : null;
  const typeLabel = spotlight.role === 'narrator' ? 'Narrator' : 'Author';
  const labels = indie ? indieLabelTexts(indie.labels) : [];
  const qa = (indie?.qa ?? []).filter((x) => x && (hasText(x.q) || hasText(x.a))).slice(0, 3);
  const books = spotlight.featuredBooks ?? [];
  // Their own books (indie only), shown first in Books.
  const ownBooks = indie ? ownBooksOf(indie.ownBooks) : [];
  const hasSocial = !!(spotlight.instagramUrl || spotlight.tiktokUrl || spotlight.threadsUrl || spotlight.websiteUrl);
  // Main and indie spotlights have a public web page to share.
  const canShare = isShareableSpotlightId(spotlight.id);
  const shareSpotlight = () => {
    if (!canShare) return;
    // The link goes in the message: Android ignores a separate url, and on
    // iPhone passing both would send the link twice.
    Share.share({
      message: `Meet ${spotlight.name} in the Beyond the Covers spotlight 💋 ${spotlightShareUrl(spotlight.id)}`,
    }).catch(() => {});
  };
  const hasPromo = !!spotlight.promo?.code;

  return (
    <View style={[styles.container, playroom && wr.page]}>
      {background}
      {/* PlayRoom: plum behind the status bar, pinned while the header scrolls away. */}
      {playroom && <PlayRoomStatusStrip height={insets.top} />}
      {/* Back stays on screen while the page scrolls (RoomHeader keeps its spot). */}
      {playroom && <FloatingBackButton tone="playroom" fallbackHref="/(tabs)/cozy" />}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
      >
        {playroom && (
          <RoomHeader
            name={tileLabel('talkDirtyToMe')}
            intro={ROOM_INTROS.talkDirtyToMe}
            monthKey={monthKey}
            irisFrom="cozy/author"
            style={{ marginBottom: 0 }}
          />
        )}
        {/* HERO */}
        <View style={[styles.hero, playroom && wr.photoBg, { paddingTop: playroom ? 0 : insets.top }]}>
          <Image source={{ uri: spotlight.headshotUrl }} style={[styles.heroImage, playroom && wr.photoBg]} />
        </View>

        {/* HEADER */}
        <View style={styles.headerBlock}>
          {/* PlayRoom: the room header already names the room. */}
          {!playroom && !indie && <Text style={styles.eyebrow}>The Mind Behind the Magic</Text>}
          <Text style={[styles.name, playroom && wr.heading]}>{spotlight.name}</Text>
          {indie ? (
            labels.length > 0 && (
              <View style={styles.labelRow}>
                {labels.map((l) => (
                  <View key={l} style={[styles.label, playroom && wr.labelPill]}>
                    <Text style={[styles.labelText, playroom && wr.labelText]}>{l}</Text>
                  </View>
                ))}
              </View>
            )
          ) : (
            <Text style={[styles.typeLabel, playroom && wr.body]}>{typeLabel}</Text>
          )}
          {canShare && (
            <TouchableOpacity
              style={[styles.shareButton, playroom && wr.shareButton]}
              onPress={shareSpotlight}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Share ${spotlight.name}'s spotlight`}
            >
              <Export size={15} color={playroom ? ROSE_GOLD : '#B83255'} weight="bold" />
              <Text style={[styles.shareText, playroom && wr.shareText]}>Share</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* SIT WITH ME (main spotlight only) */}
        {!indie && hasText(spotlight.sitWithMe) && (
          <View style={styles.swmSection}>
            <Divider label="Sit With Me" playroom={playroom} />
            <Text style={[styles.swmText, playroom && wr.quote]}>"{spotlight.sitWithMe}"</Text>
          </View>
        )}

        {/* FULL BIO */}
        {hasText(spotlight.bio) && (
          <View style={styles.bodySection}>
            <Text style={[styles.bioText, playroom && wr.body]}>{spotlight.bio}</Text>
          </View>
        )}

        {/* IN THEIR WORDS (indie) */}
        {qa.length > 0 && (
          <View style={styles.swmSection}>
            <Divider label="In Their Words" playroom={playroom} />
            {qa.map((x, i) => (
              <View key={i} style={i > 0 ? styles.qaGap : undefined}>
                {hasText(x.q) && <Text style={[styles.qaQ, playroom && wr.heading]}>{x.q}</Text>}
                {hasText(x.a) && <Text style={[styles.qaA, playroom && wr.quote]}>{x.a}</Text>}
              </View>
            ))}
          </View>
        )}

        {/* WHY READERS LOVE THEM (indie) */}
        {indie && hasText(indie.readersLove) && (
          <View style={styles.swmSection}>
            <Divider label="Why Readers Love Them" playroom={playroom} />
            <Text style={[styles.bioText, styles.centered, playroom && wr.body]}>{indie.readersLove}</Text>
          </View>
        )}

        {/* PERFECT IF YOU LIKE (indie) */}
        {indie && hasText(indie.perfectIfYouLike) && (
          <View style={styles.swmSection}>
            <Divider label="Perfect If You Like" playroom={playroom} />
            <Text style={[styles.swmText, playroom && wr.quote]}>{indie.perfectIfYouLike}</Text>
          </View>
        )}

        {/* BOOKS */}
        {(ownBooks.length > 0 || books.length > 0) && (
          <View style={styles.bodySection}>
            <Text style={[styles.sectionTitle, playroom && wr.eyebrow]}>{`${spotlight.role === 'narrator' ? 'Narrated by' : 'Books by'} ${spotlight.name}`}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.scrollRow}
            >
              {ownBooks.map((book, i) => {
                const link = safeWebLink(book.link);
                const badge = ownBookBadge(book);
                const card = (
                  <>
                    {/* The whole cover, never cropped. */}
                    <View style={[styles.smallBookCover, playroom && wr.photoBg]}>
                      <Image source={{ uri: book.coverUrl }} style={styles.smallBookCoverImage} contentFit="contain" />
                    </View>
                    {badge && (
                      <View style={[styles.soonBadge, playroom && wr.soonBadge]}>
                        <Text style={[styles.soonBadgeText, playroom && wr.soonBadgeText]} numberOfLines={1}>{badge}</Text>
                      </View>
                    )}
                    <Text style={[styles.smallBookTitle, playroom && wr.cardTitle]} numberOfLines={2}>{book.title}</Text>
                  </>
                );
                // Opens their link in the browser; with no link it isn't tappable.
                return link ? (
                  <TouchableOpacity
                    key={`own-${i}`}
                    style={[styles.smallBookCard, playroom && wr.card]}
                    onPress={() => openLink(link)}
                    accessibilityRole="link"
                    accessibilityLabel={[book.title, badge].filter(Boolean).join(', ')}
                  >
                    {card}
                  </TouchableOpacity>
                ) : (
                  <View key={`own-${i}`} style={[styles.smallBookCard, playroom && wr.card]} accessible accessibilityLabel={[book.title, badge].filter(Boolean).join(', ')}>
                    {card}
                  </View>
                );
              })}
              {books.map((book) => (
                <TouchableOpacity
                  key={book.workId}
                  style={[styles.smallBookCard, playroom && wr.card]}
                  onPress={() => router.push(`/book?workId=${book.workId}` as any)}
                >
                  <View style={[styles.smallBookCover, playroom && wr.photoBg]}>
                    <Image source={{ uri: book.coverUrl }} style={styles.smallBookCoverImage} />
                  </View>
                  <Text style={[styles.smallBookTitle, playroom && wr.cardTitle]} numberOfLines={2}>{book.title}</Text>
                  <Text style={[styles.smallBookAuthor, playroom && wr.cardBody]} numberOfLines={1}>{book.author}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* CONNECT */}
        {hasSocial && (
          <View style={styles.bodySection}>
            <Text style={[styles.sectionTitle, styles.sectionTitleCentered, playroom && wr.eyebrow]}>Connect</Text>
            <View style={styles.socialRow}>
              {spotlight.instagramUrl && (
                <TouchableOpacity
                  style={[styles.socialButton, playroom && wr.card]}
                  onPress={() => openLink(spotlight.instagramUrl!)}
                >
                  <Ionicons name="logo-instagram" size={22} color={socialIconColor} />
                </TouchableOpacity>
              )}
              {spotlight.tiktokUrl && (
                <TouchableOpacity
                  style={[styles.socialButton, playroom && wr.card]}
                  onPress={() => openLink(spotlight.tiktokUrl!)}
                >
                  <FontAwesome5 name="tiktok" size={20} color={socialIconColor} />
                </TouchableOpacity>
              )}
              {spotlight.threadsUrl && (
                <TouchableOpacity
                  style={[styles.socialButton, playroom && wr.card]}
                  onPress={() => openLink(spotlight.threadsUrl!)}
                  accessibilityRole="link"
                  accessibilityLabel="Threads"
                >
                  <Ionicons name="logo-threads" size={21} color={socialIconColor} />
                </TouchableOpacity>
              )}
              {spotlight.websiteUrl && (
                <TouchableOpacity
                  style={[styles.socialButton, playroom && wr.card]}
                  onPress={() => openLink(spotlight.websiteUrl!)}
                >
                  <Ionicons name="globe-outline" size={22} color={socialIconColor} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* PROMO */}
        {hasPromo && (
          <View style={styles.bodySection}>
            <Text style={[styles.sectionTitle, styles.sectionTitleCentered, playroom && wr.eyebrow]}>Special Offer</Text>
            {spotlight.promo!.label && (
              <Text style={[styles.promoHeadline, playroom && wr.quote]}>{spotlight.promo!.label}</Text>
            )}
            <PromoCode code={spotlight.promo!.code!} playroom={playroom} />
            {spotlight.promo!.endDate && (
              <Text style={[styles.promoEndDate, playroom && wr.body]}>Through {formatEndDate(spotlight.promo!.endDate)}</Text>
            )}
          </View>
        )}

        {/* SUGGEST A SPOTLIGHT — community submission entry */}
        <View style={styles.bodySection}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.submitCard, playroom && wr.card]}
            onPress={() => { if (!requireAccount('submission', { source: 'submissions' })) router.push('/submissions/author' as never); }}
          >
            <Text style={[styles.submitCardBody, playroom && wr.cardBody]}>
              Know an author or narrator we should spotlight?
            </Text>
            <Text style={[styles.submitCardCta, playroom && wr.labelText]}>Tell us →</Text>
          </TouchableOpacity>
        </View>

        {/* BACK */}
        <View style={styles.bodySection}>
          <TouchableOpacity style={[styles.backButton, playroom && wr.outline]} onPress={() => router.back()}>
            <Text style={[styles.backButtonText, playroom && wr.body]}>{backLabel}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F4F8' },
  hero: { width: '100%', backgroundColor: '#F0DCE2' },
  heroImage: { width: '100%', aspectRatio: 4 / 3, backgroundColor: '#F0DCE2' },
  headerBlock: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.md, alignItems: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '300', letterSpacing: 2.2, textTransform: 'uppercase', color: '#b0a090', textAlign: 'center', marginBottom: 10 },
  name: { fontSize: 34, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', textAlign: 'center', lineHeight: 38 },
  typeLabel: { fontSize: 13, fontStyle: 'italic', color: '#8a7c6e', marginTop: 6 },
  labelRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10 },
  label: { borderWidth: 1, borderColor: '#B83255', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  labelText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: '#B83255' },
  shareButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, borderWidth: 1, borderColor: '#B83255', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  shareText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: '#B83255' },
  swmSection: { paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.md },
  swmDivider: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  swmDividerLine: { flex: 1, height: 1, backgroundColor: '#e8e0d4' },
  swmDividerText: { marginHorizontal: 12, fontSize: 10, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: '#C4A882' },
  swmText: { fontSize: 17, fontStyle: 'italic', color: '#3d352e', textAlign: 'center', lineHeight: 26 },
  qaGap: { marginTop: spacing.md },
  qaQ: { fontSize: 16, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48', textAlign: 'center', lineHeight: 22, marginBottom: 6 },
  qaA: { fontSize: 15, fontStyle: 'italic', color: '#3d352e', textAlign: 'center', lineHeight: 24 },
  bodySection: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  bioText: { fontSize: 15, fontWeight: '300', color: '#3d352e', lineHeight: 26 },
  centered: { textAlign: 'center' },
  sectionTitle: { fontSize: 13, fontWeight: '400', letterSpacing: 1.6, textTransform: 'uppercase', color: '#7a6e62', marginBottom: 14 },
  sectionTitleCentered: { textAlign: 'center' },
  scrollRow: { gap: 14, paddingBottom: 4 },
  smallBookCard: { width: 120, flexShrink: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2, borderWidth: 1, borderColor: '#f0ede4' },
  smallBookCover: { width: '100%', height: 100, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E6EAF0' },
  smallBookCoverImage: { width: '100%', height: '100%' },
  smallBookTitle: { marginTop: 10, fontSize: 13, fontWeight: '400', color: '#0F2A48', lineHeight: 18 },
  smallBookAuthor: { fontSize: 11, color: '#6A5969', marginTop: 3, fontWeight: '300' },
  soonBadge: { alignSelf: 'flex-start', marginTop: 8, borderWidth: 1, borderColor: '#B83255', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, maxWidth: '100%' },
  soonBadgeText: { fontSize: 9, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: '#B83255' },
  socialRow: { flexDirection: 'row', justifyContent: 'center', gap: 14 },
  socialButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#f0ede4', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  promoHeadline: { fontSize: 14, fontStyle: 'italic', color: '#3d352e', textAlign: 'center', marginBottom: 10 },
  promoEndDate: { fontSize: 11, color: '#9c8f7e', textAlign: 'center', marginTop: 8, fontStyle: 'italic' },
  promoContainer: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fde8ed', borderRadius: 8, padding: 6 },
  promoText: { flex: 1 },
  promoLabel: { fontSize: 9, fontWeight: '700', color: '#B83255', letterSpacing: 0.6, textTransform: 'uppercase', lineHeight: 14 },
  promoCode: { fontSize: 12, fontWeight: '700', color: '#B83255' },
  promoCopyButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#B83255', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  promoCopyButtonActive: { backgroundColor: '#B83255' },
  promoCopyText: { fontSize: 10, fontWeight: '600', color: '#B83255' },
  promoCopyTextActive: { color: '#fff' },
  backButton: { alignSelf: 'center', borderWidth: 1, borderColor: '#ddd4c8', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, marginTop: spacing.md },
  backButtonText: { fontSize: 12, fontWeight: '400', color: '#9c8f7e', letterSpacing: 0.4 },
  errorText: { fontSize: 15, color: '#6A5969', textAlign: 'center', marginBottom: spacing.lg },
  // Community submission card — bottom of the author/narrator spotlight detail
  submitCard: {
    width: '100%',
    backgroundColor: '#FDF5F7',
    borderWidth: 1,
    borderColor: '#F0DCE2',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 18,
    shadowColor: '#0F2A48',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  submitCardBody: {
    fontSize: 13,
    fontStyle: 'italic',
    color: '#6A5969',
    lineHeight: 20,
    marginBottom: 10,
  },
  submitCardCta: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B83255',
    letterSpacing: 0.4,
    textAlign: 'right',
  },
});

// Text over the background photo gets a soft shadow so it stays readable.
const shadow = { textShadowColor: 'rgba(20,4,10,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;

// PlayRoom months: the PlayRoom home's wine, champagne, rose gold and gold,
// laid over the Classic styles above.
const wr = StyleSheet.create({
  page: { backgroundColor: WINE },
  photoBg: { backgroundColor: '#5C1F33' },
  heading: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_TILE, fontStyle: 'normal' },
  body: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_BODY, fontWeight: 'normal' },
  quote: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_THEME, fontStyle: 'normal' },
  eyebrow: { ...shadow, color: ROSE_GOLD, fontFamily: FONT_CAPS, fontWeight: 'normal' },
  goldLine: { backgroundColor: GOLD, opacity: 0.9 },
  card: { backgroundColor: TILE_FILL, borderColor: CARD_BORDER, shadowOpacity: 0, elevation: 0 },
  cardTitle: { color: CHAMPAGNE, fontFamily: FONT_TILE },
  cardBody: { color: CHAMPAGNE, opacity: 0.85, fontFamily: FONT_BODY, fontWeight: 'normal' },
  outline: { borderColor: CARD_BORDER, backgroundColor: 'rgba(58,10,26,0.4)' },
  labelPill: { borderColor: ROSE_GOLD },
  labelText: { color: ROSE_GOLD, fontFamily: FONT_BODY, fontWeight: 'normal' },
  rose: { color: ROSE_GOLD },
  onRose: { color: WINE },
  promoContainer: { backgroundColor: TILE_FILL, borderWidth: 1, borderColor: CARD_BORDER },
  promoCopyButton: { borderColor: ROSE_GOLD },
  promoCopyButtonActive: { backgroundColor: ROSE_GOLD },
  shareButton: { borderColor: ROSE_GOLD, backgroundColor: 'rgba(58,10,26,0.4)' },
  soonBadge: { borderColor: ROSE_GOLD },
  soonBadgeText: { color: ROSE_GOLD, fontFamily: FONT_BODY, fontWeight: 'normal' },
  shareText: { color: ROSE_GOLD, fontFamily: FONT_CAPS, fontWeight: 'normal', fontSize: 14, letterSpacing: 1 },
});
