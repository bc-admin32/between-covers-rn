import { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Linking, Share } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { Export } from '../icons';
import { spacing } from '../../lib/theme';
import {
  indieLabelTexts, hasText, isShareableSpotlightId, spotlightShareUrl,
  ownBooksOf, ownBookReleaseLine, safeWebLink,
  type AuthorSpotlight, type IndieSpotlight,
} from '../../lib/spotlights';
import {
  WINE, CHAMPAGNE, ROSE_GOLD, GOLD, TILE_FILL, CARD_BORDER,
  FONT_CAPS, FONT_TILE, FONT_BODY, FONT_THEME,
} from '../playroom/playroomStyle';

// One person's full spotlight: photo, name, labels, Share, Sit With Me, bio,
// "A Little Something About {name}", In Their Words, Why Readers Love Them,
// Perfect If You Like, books, links and promo. Used by the author page and by
// the Beyond the Covers page when exactly one person is featured, so the two
// always match. PlayRoom months use the wine look; Classic months look as before.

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

export default function SpotlightContent({ spotlight, indie: isIndie, playroom, topInset = 0 }: {
  spotlight: AuthorSpotlight | IndieSpotlight;
  /** An Indie & Newbie spotlight (labels, Q&A, their own books). */
  indie: boolean;
  playroom: boolean;
  /** Space above the photo on Classic pages (the safe area). */
  topInset?: number;
}) {
  const router = useRouter();
  const socialIconColor = playroom ? CHAMPAGNE : '#0F2A48';
  const indie = isIndie ? (spotlight as IndieSpotlight) : null;
  const typeLabel = spotlight.role === 'narrator' ? 'Narrator' : 'Author';
  const labels = indie ? indieLabelTexts(indie.labels) : [];
  const qa = (indie?.qa ?? []).filter((x) => x && (hasText(x.q) || hasText(x.a))).slice(0, 3);
  const books = spotlight.featuredBooks ?? [];
  // Their own books (indie only), shown first in Books as full-width rows.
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
    <>
      {/* HERO */}
      <View style={[styles.hero, playroom && wr.photoBg, { paddingTop: playroom ? 0 : topInset }]}>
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

      {/* A LITTLE SOMETHING ABOUT {NAME} */}
      {hasText(spotlight.funFact) && (
        <View style={styles.bodySection}>
          <View style={[styles.factCard, playroom && wr.card]}>
            <Text style={[styles.factTitle, playroom && wr.factTitle]}>{`A Little Something About ${spotlight.name}`}</Text>
            <Text style={[styles.factText, playroom && wr.body]}>{spotlight.funFact}</Text>
          </View>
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

      {/* BOOKS: their own books as rows, then the catalog carousel */}
      {(ownBooks.length > 0 || books.length > 0) && (
        <View style={styles.bodySection}>
          <Text style={[styles.sectionTitle, playroom && wr.eyebrow]}>{`${spotlight.role === 'narrator' ? 'Narrated by' : 'Books by'} ${spotlight.name}`}</Text>
          {ownBooks.map((book, i) => {
            const link = safeWebLink(book.link);
            const when = ownBookReleaseLine(book);
            const row = (
              <>
                {/* The whole cover, never cropped. */}
                <View style={[styles.ownCover, playroom && wr.photoBg]}>
                  <Image source={{ uri: book.coverUrl }} style={styles.fill} contentFit="contain" />
                </View>
                <View style={styles.ownText}>
                  {when && <Text style={[styles.ownWhen, playroom && wr.rose]}>{when}</Text>}
                  <Text style={[styles.ownTitle, playroom && wr.cardTitle]}>{book.title}</Text>
                  {hasText(book.blurb) && <Text style={[styles.ownBlurb, playroom && wr.cardBody]}>{book.blurb}</Text>}
                </View>
              </>
            );
            const label = [book.title, when].filter(Boolean).join(', ');
            // Opens their link in the browser; with no link it isn't tappable.
            return link ? (
              <TouchableOpacity
                key={`own-${i}`}
                style={[styles.ownRow, playroom && wr.card]}
                onPress={() => openLink(link)}
                activeOpacity={0.85}
                accessibilityRole="link"
                accessibilityLabel={label}
              >
                {row}
              </TouchableOpacity>
            ) : (
              <View key={`own-${i}`} style={[styles.ownRow, playroom && wr.card]} accessible accessibilityLabel={label}>
                {row}
              </View>
            );
          })}
          {books.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.scrollRow}
              style={ownBooks.length > 0 ? styles.afterOwn : undefined}
            >
              {books.map((book) => (
                <TouchableOpacity
                  key={book.workId}
                  style={[styles.smallBookCard, playroom && wr.card]}
                  onPress={() => router.push(`/book?workId=${book.workId}` as any)}
                >
                  <View style={[styles.smallBookCover, playroom && wr.photoBg]}>
                    <Image source={{ uri: book.coverUrl }} style={styles.fill} />
                  </View>
                  <Text style={[styles.smallBookTitle, playroom && wr.cardTitle]} numberOfLines={2}>{book.title}</Text>
                  <Text style={[styles.smallBookAuthor, playroom && wr.cardBody]} numberOfLines={1}>{book.author}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {/* CONNECT */}
      {hasSocial && (
        <View style={styles.bodySection}>
          <Text style={[styles.sectionTitle, styles.sectionTitleCentered, playroom && wr.eyebrow]}>Connect</Text>
          <View style={styles.socialRow}>
            {spotlight.instagramUrl && (
              <TouchableOpacity style={[styles.socialButton, playroom && wr.card]} onPress={() => openLink(spotlight.instagramUrl!)}>
                <Ionicons name="logo-instagram" size={22} color={socialIconColor} />
              </TouchableOpacity>
            )}
            {spotlight.tiktokUrl && (
              <TouchableOpacity style={[styles.socialButton, playroom && wr.card]} onPress={() => openLink(spotlight.tiktokUrl!)}>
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
              <TouchableOpacity style={[styles.socialButton, playroom && wr.card]} onPress={() => openLink(spotlight.websiteUrl!)}>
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
    </>
  );
}

const styles = StyleSheet.create({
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
  factCard: { backgroundColor: '#FDF5F7', borderWidth: 1, borderColor: '#F0DCE2', borderRadius: 16, paddingHorizontal: 18, paddingVertical: 16 },
  factTitle: { fontSize: 19, lineHeight: 24, fontFamily: 'Cormorant_700Bold_Italic', color: '#B83255', marginBottom: 6 },
  factText: { fontSize: 15, fontWeight: '300', color: '#3d352e', lineHeight: 24 },
  sectionTitle: { fontSize: 13, fontWeight: '400', letterSpacing: 1.6, textTransform: 'uppercase', color: '#7a6e62', marginBottom: 14 },
  sectionTitleCentered: { textAlign: 'center' },
  fill: { width: '100%', height: '100%' },
  ownRow: { flexDirection: 'row', gap: 14, backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#f0ede4', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2 },
  ownCover: { width: 96, aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E6EAF0' },
  ownText: { flex: 1, minWidth: 0 },
  ownWhen: { fontSize: 12, fontWeight: '700', color: '#B83255', marginBottom: 2 },
  ownTitle: { fontSize: 20, lineHeight: 24, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48' },
  ownBlurb: { fontSize: 13, lineHeight: 20, fontWeight: '300', color: '#3d352e', marginTop: 6 },
  afterOwn: { marginTop: 4 },
  scrollRow: { gap: 14, paddingBottom: 4 },
  smallBookCard: { width: 120, flexShrink: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2, borderWidth: 1, borderColor: '#f0ede4' },
  smallBookCover: { width: '100%', height: 100, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E6EAF0' },
  smallBookTitle: { marginTop: 10, fontSize: 13, fontWeight: '400', color: '#0F2A48', lineHeight: 18 },
  smallBookAuthor: { fontSize: 11, color: '#6A5969', marginTop: 3, fontWeight: '300' },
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
});

// Text over the background photo gets a soft shadow so it stays readable.
const shadow = { textShadowColor: 'rgba(20,4,10,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;

// PlayRoom months: the PlayRoom home's wine, champagne, rose gold and gold,
// laid over the Classic styles above.
const wr = StyleSheet.create({
  photoBg: { backgroundColor: '#5C1F33' },
  heading: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_TILE, fontStyle: 'normal' },
  body: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_BODY, fontWeight: 'normal' },
  quote: { ...shadow, color: CHAMPAGNE, fontFamily: FONT_THEME, fontStyle: 'normal' },
  eyebrow: { ...shadow, color: ROSE_GOLD, fontFamily: FONT_CAPS, fontWeight: 'normal' },
  goldLine: { backgroundColor: GOLD, opacity: 0.9 },
  card: { backgroundColor: TILE_FILL, borderColor: CARD_BORDER, shadowOpacity: 0, elevation: 0 },
  cardTitle: { color: CHAMPAGNE, fontFamily: FONT_TILE },
  cardBody: { color: CHAMPAGNE, opacity: 0.85, fontFamily: FONT_BODY, fontWeight: 'normal' },
  factTitle: { color: ROSE_GOLD, fontFamily: FONT_TILE },
  labelPill: { borderColor: ROSE_GOLD },
  labelText: { color: ROSE_GOLD, fontFamily: FONT_BODY, fontWeight: 'normal' },
  rose: { color: ROSE_GOLD },
  onRose: { color: WINE },
  promoContainer: { backgroundColor: TILE_FILL, borderWidth: 1, borderColor: CARD_BORDER },
  promoCopyButton: { borderColor: ROSE_GOLD },
  promoCopyButtonActive: { backgroundColor: ROSE_GOLD },
  shareButton: { borderColor: ROSE_GOLD, backgroundColor: 'rgba(58,10,26,0.4)' },
  shareText: { color: ROSE_GOLD, fontFamily: FONT_CAPS, fontWeight: 'normal', fontSize: 14, letterSpacing: 1 },
});
