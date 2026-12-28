import { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Linking, Share } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { Export } from '../icons';
import { spacing } from '../../lib/theme';
import {
  indieLabelText, quoteSourceText, hasText, isShareableSpotlightId, spotlightShareUrl,
  ownBooksOf, ownBookReleaseLine, safeWebLink,
  type AuthorSpotlight, type IndieSpotlight,
} from '../../lib/spotlights';
import { PR } from '../../lib/playroomPage';

// One person's full spotlight: photo, name, labels, Share, Sit With Me, bio,
// "A Little Something About {name}", In Their Words, Why Readers Love Them,
// Perfect If You Like, books, links and promo. Used by the author page and by
// the Beyond the Covers page when exactly one person is featured, so the two
// always match. PlayRoom months use the PlayRoom rooms' light look (linen page,
// warm-white cards, dark text, raspberry accents) under the wine room header;
// Classic months look as before.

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
      {/* Beyond the Covers: section-header size, always one line. */}
      <Text
        style={[styles.swmDividerText, playroom && wr.eyebrow, playroom && wr.dividerText]}
        numberOfLines={playroom ? 1 : undefined}
        adjustsFontSizeToFit={playroom}
        minimumFontScale={0.85}
      >
        {label}
      </Text>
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
  const socialIconColor = playroom ? PR.rose : '#0F2A48';
  const indie = isIndie ? (spotlight as IndieSpotlight) : null;
  const typeLabel = spotlight.role === 'narrator' ? 'Narrator' : 'Author';
  // The line under the name: "Debut Author" etc., or "Author" / "Narrator"
  // for the main spotlight.
  const category = indie ? indieLabelText(indie.labels) : typeLabel;
  const qa = (indie?.qa ?? []).filter((x) => x && (hasText(x.q) || hasText(x.a))).slice(0, 3);
  const books = spotlight.featuredBooks ?? [];
  // Their own books (indie only), shown first in Books as full-width rows.
  const ownBooks = indie ? ownBooksOf(indie.ownBooks) : [];
  // Each link shows only when it has text; Connect only when one does.
  const social = {
    instagram: hasText(spotlight.instagramUrl) ? spotlight.instagramUrl.trim() : null,
    tiktok: hasText(spotlight.tiktokUrl) ? spotlight.tiktokUrl.trim() : null,
    threads: hasText(spotlight.threadsUrl) ? spotlight.threadsUrl.trim() : null,
    website: hasText(spotlight.websiteUrl) ? spotlight.websiteUrl.trim() : null,
  };
  const hasSocial = !!(social.instagram || social.tiktok || social.threads || social.website);
  // The wide crop made for this photo; older photos have only the round one,
  // which is then lined up toward the top so heads aren't cut off.
  const wide = hasText(spotlight.headshotWideUrl) ? spotlight.headshotWideUrl : null;
  const photo = wide ?? (hasText(spotlight.headshotUrl) ? spotlight.headshotUrl : null);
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
  const hasPromo = hasText(spotlight.promo?.code);
  // One featured quote, as on the web page: the short one, or the full one
  // when there's no short one.
  const quote = [spotlight.quoteShort, spotlight.quoteFull].find(hasText)?.trim();
  const quoteSource = quote ? quoteSourceText(spotlight.quoteSource) : null;
  // 32 pt below the quote's line whatever comes next: PlayRoom's Behind the Pages has
  // a smaller gap of its own (bioSection) than the other sections.
  const bioIsNext = !(!indie && hasText(spotlight.sitWithMe)) && hasText(spotlight.bio);
  const quoteGap = 32 - (playroom && bioIsNext ? spacing.sm : spacing.lg);

  return (
    <>
      {/* HERO: always 4:3, so the wide crop made in the admin fits exactly. */}
      <View style={[styles.hero, playroom && wr.photoBg, { paddingTop: playroom ? 0 : topInset }]}>
        {/* No photo yet: nothing here (the safe area still applies). */}
        {photo && (
          <Image
            source={{ uri: photo }}
            style={[styles.heroImage, playroom && wr.photoBg]}
            contentFit="cover"
            contentPosition={wide ? 'center' : { left: '50%', top: '20%' }}
            accessible={false}
          />
        )}
      </View>

      {/* HEADER */}
      {playroom ? (
        // Beyond the Covers: name and category centred on the page, with the
        // round share button at the right edge (lined up with the boxes). An
        // empty column of the same width on the left keeps the name centred,
        // so a long name wraps instead of running under the button.
        <View style={[styles.headerBlock, wr.headerRow]}>
          {canShare && <View style={wr.headerSide} />}
          <View style={wr.headerMiddle}>
            <Text style={[styles.name, wr.heading]}>{spotlight.name}</Text>
            {category ? <Text style={wr.category} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{category}</Text> : null}
          </View>
          {canShare && (
            <TouchableOpacity
              style={[wr.headerSide, wr.shareRound]}
              onPress={shareSpotlight}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Share ${spotlight.name}'s page`}
            >
              <Export size={18} color={PR.rose} weight="bold" />
            </TouchableOpacity>
          )}
        </View>
      ) : (
      <View style={styles.headerBlock}>
        {!indie && <Text style={styles.eyebrow}>The Mind Behind the Magic</Text>}
        <Text style={styles.name}>{spotlight.name}</Text>
        {indie ? (
          category && (
            <View style={styles.labelRow}>
              <View style={styles.label}>
                <Text style={styles.labelText}>{category}</Text>
              </View>
            </View>
          )
        ) : (
          <Text style={styles.typeLabel}>{typeLabel}</Text>
        )}
        {canShare && (
          <TouchableOpacity
            style={styles.shareButton}
            onPress={shareSpotlight}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Share ${spotlight.name}'s spotlight`}
          >
            <Export size={15} color="#B83255" weight="bold" />
            <Text style={styles.shareText}>Share</Text>
          </TouchableOpacity>
        )}
      </View>
      )}

      {/* FEATURED QUOTE: nothing at all when there's no quote. */}
      {quote && (
        <View style={[styles.featuredQuote, { marginBottom: quoteGap }]}>
          <Text style={styles.featuredQuoteText}>“{quote}”</Text>
          {quoteSource && <Text style={styles.featuredQuoteSource}>— {quoteSource}</Text>}
          <View style={styles.featuredQuoteLine} />
        </View>
      )}

      {/* SIT WITH ME (main spotlight only) */}
      {!indie && hasText(spotlight.sitWithMe) && (
        <View style={styles.swmSection}>
          <Divider label="Sit With Me" playroom={playroom} />
          <Text style={[styles.swmText, playroom && wr.quote]}>"{spotlight.sitWithMe.trim()}"</Text>
        </View>
      )}

      {/* BEHIND THE PAGES: the full bio */}
      {hasText(spotlight.bio) && (
        <View style={[styles.bodySection, playroom && wr.bioSection]}>
          <Text style={[styles.sectionTitle, playroom && wr.eyebrow]}>Behind the Pages</Text>
          <Text style={[styles.bioText, playroom && wr.body]}>{spotlight.bio.trim()}</Text>
        </View>
      )}

      {/* A LITTLE SOMETHING ABOUT {NAME} */}
      {hasText(spotlight.funFact) && (
        <View style={styles.bodySection}>
          <View style={[styles.factCard, playroom && wr.fact]}>
            <Text style={[styles.factTitle, playroom && wr.factTitle]}>{`A Little Something About ${spotlight.name}`}</Text>
            <Text style={[styles.factText, playroom && wr.body]}>{spotlight.funFact.trim()}</Text>
          </View>
        </View>
      )}

      {/* IN THEIR WORDS (indie) */}
      {qa.length > 0 && (
        <View style={styles.swmSection}>
          <Divider label="In Their Words" playroom={playroom} />
          {qa.map((x, i) => (
            <View key={i} style={i > 0 ? styles.qaGap : undefined}>
              {hasText(x.q) && <Text style={[styles.qaQ, playroom && wr.heading]}>{x.q.trim()}</Text>}
              {hasText(x.a) && <Text style={[styles.qaA, playroom && wr.quote]}>{x.a.trim()}</Text>}
            </View>
          ))}
        </View>
      )}

      {/* WHY READERS LOVE THEM (indie) */}
      {indie && hasText(indie.readersLove) && (
        <View style={styles.swmSection}>
          <Divider label="Why Readers Love Them" playroom={playroom} />
          <Text style={[styles.bioText, styles.centered, playroom && wr.body]}>{indie.readersLove.trim()}</Text>
        </View>
      )}

      {/* PERFECT IF YOU LIKE (indie) */}
      {indie && hasText(indie.perfectIfYouLike) && (
        <View style={styles.swmSection}>
          <Divider label="Perfect If You Like" playroom={playroom} />
          <Text style={[styles.swmText, playroom && wr.quote]}>{indie.perfectIfYouLike.trim()}</Text>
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
                {/* The whole cover on white, never cropped or stretched; the
                    box keeps its size however long the description is. */}
                <View style={[styles.ownCover, playroom && wr.ownCover]}>
                  <Image source={{ uri: book.coverUrl }} style={styles.fill} contentFit="contain" accessible={false} />
                </View>
                <View style={styles.ownText}>
                  {when && <Text style={[styles.ownWhen, playroom && wr.rose]}>{when}</Text>}
                  <Text style={[styles.ownTitle, playroom && wr.cardTitle]}>{book.title.trim()}</Text>
                  {hasText(book.blurb) && <Text style={[styles.ownBlurb, playroom && wr.cardBody]}>{book.blurb.trim()}</Text>}
                </View>
              </>
            );
            const label = [book.title.trim(), when].filter(Boolean).join(', ');
            // Opens their link in the browser; with no link it isn't tappable.
            return link ? (
              <TouchableOpacity
                key={`own-${i}`}
                style={[styles.ownRow, playroom && wr.ownRow]}
                onPress={() => openLink(link)}
                activeOpacity={0.85}
                accessibilityRole="link"
                accessibilityLabel={label}
              >
                {row}
              </TouchableOpacity>
            ) : (
              <View key={`own-${i}`} style={[styles.ownRow, playroom && wr.ownRow]} accessible accessibilityLabel={label}>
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
                  style={[styles.smallBookCard, playroom && wr.smallBookCard]}
                  onPress={() => router.push(`/book?workId=${book.workId}` as any)}
                >
                  <View style={styles.smallBookCover}>
                    <Image source={{ uri: book.coverUrl }} style={styles.fill} contentFit="contain" accessible={false} />
                  </View>
                  <Text style={[styles.smallBookTitle, playroom && wr.cardTitle]} numberOfLines={2}>{book.title}</Text>
                  {hasText(book.author) && (
                    <Text style={[styles.smallBookAuthor, playroom && wr.cardBody]} numberOfLines={1}>{book.author}</Text>
                  )}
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
            {social.instagram && (
              <TouchableOpacity
                style={[styles.socialButton, playroom && wr.card]}
                onPress={() => openLink(social.instagram!)}
                accessibilityRole="link"
                accessibilityLabel="Instagram"
              >
                <Ionicons name="logo-instagram" size={22} color={socialIconColor} />
              </TouchableOpacity>
            )}
            {social.tiktok && (
              <TouchableOpacity
                style={[styles.socialButton, playroom && wr.card]}
                onPress={() => openLink(social.tiktok!)}
                accessibilityRole="link"
                accessibilityLabel="TikTok"
              >
                <FontAwesome5 name="tiktok" size={20} color={socialIconColor} />
              </TouchableOpacity>
            )}
            {social.threads && (
              <TouchableOpacity
                style={[styles.socialButton, playroom && wr.card]}
                onPress={() => openLink(social.threads!)}
                accessibilityRole="link"
                accessibilityLabel="Threads"
              >
                <Ionicons name="logo-threads" size={21} color={socialIconColor} />
              </TouchableOpacity>
            )}
            {social.website && (
              <TouchableOpacity
                style={[styles.socialButton, playroom && wr.card]}
                onPress={() => openLink(social.website!)}
                accessibilityRole="link"
                accessibilityLabel="Website"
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
          {hasText(spotlight.promo!.label) && (
            <Text style={[styles.promoHeadline, playroom && wr.quote]}>{spotlight.promo!.label.trim()}</Text>
          )}
          <PromoCode code={spotlight.promo!.code!.trim()} playroom={playroom} />
          {hasText(spotlight.promo!.endDate) && (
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
  // The web page's quote (app/spotlight there), sized for a phone: burgundy
  // italic serif, its source, then a line. 32 above (16 is the name section's).
  featuredQuote: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  featuredQuoteText: { fontSize: 26, lineHeight: 34, fontFamily: 'Cormorant_400Regular_Italic', color: '#6B2440', textAlign: 'center' },
  featuredQuoteSource: { fontSize: 13, lineHeight: 18, color: '#6A5560', textAlign: 'center', marginTop: 12 },
  featuredQuoteLine: { height: 1, backgroundColor: '#DDD5C4', marginTop: spacing.xl },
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
  ownRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#f0ede4', shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2 },
  // White behind the cover, with a thin border so the box shows on a light card.
  ownCover: { width: 96, height: 144, flexShrink: 0, borderRadius: 8, overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: PR.cardBorder },
  ownText: { flex: 1, minWidth: 0 },
  ownWhen: { fontSize: 12, fontWeight: '700', color: '#B83255', marginBottom: 2 },
  ownTitle: { fontSize: 20, lineHeight: 24, fontFamily: 'Cormorant_700Bold_Italic', color: '#0F2A48' },
  ownBlurb: { fontSize: 13, lineHeight: 20, fontWeight: '300', color: '#3d352e', marginTop: 6 },
  afterOwn: { marginTop: 4 },
  scrollRow: { gap: 14, paddingBottom: 4 },
  smallBookCard: { width: 120, flexShrink: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2, borderWidth: 1, borderColor: '#f0ede4' },
  smallBookCover: { width: '100%', aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: PR.cardBorder },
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

// PlayRoom months (Beyond the Covers): the rooms' colors (lib/playroomPage PR)
// over the Classic styles above. Headings #1A1A2E, body #6A5550 and raspberry
// #B83255 all pass AA on the ivory page, on white and on the blush.
// Content boxes have Pillow Talk's light pink outline; section titles are bold.
const bookCard = { backgroundColor: PR.white, borderColor: PR.pinkBorder } as const;
const wr = StyleSheet.create({
  photoBg: { backgroundColor: PR.coverBg },
  heading: { color: PR.heading },
  // Body text: a little darker, and regular rather than light (real weights).
  body: { color: PR.bodyStrong, fontWeight: '400' },
  quote: { color: PR.bodyStrong },
  // Section titles and divider labels (the system font's own bold).
  eyebrow: { color: PR.eyebrow, fontWeight: '700' },
  // Divider labels at the section titles' size; one line even on small phones.
  dividerText: { fontSize: 13, letterSpacing: 1.6, flexShrink: 1, textAlign: 'center' },
  goldLine: { backgroundColor: PR.cardBorder },
  // Name section: [empty 44 | name and category | share 44], sides as wide as
  // the content boxes' padding so the button lines up with their right edge.
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerSide: { width: 44, height: 44 },
  headerMiddle: { flex: 1, minWidth: 0, alignItems: 'center' },
  category: { marginTop: 6, fontSize: 11, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase', color: PR.rose, textAlign: 'center' },
  shareRound: { borderRadius: 22, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.card, alignItems: 'center', justifyContent: 'center' },
  // "Behind the Pages": the same gap above it as between the other sections.
  bioSection: { marginTop: spacing.sm },
  // Their own book covers about 12% larger (96 × 144 → 108 × 162, still 2:3).
  ownCover: { width: 108, height: 162 },
  // Round link buttons: button styling, with the boxes' light pink outline.
  card: { backgroundColor: PR.card, borderColor: PR.pinkBorder },
  // "A Little Something About {name}": the blush box.
  fact: { backgroundColor: PR.blush, borderColor: PR.pinkBorder },
  // Book cards and rows: white, pink outline. A row centres its cover, and
  // its text when that's shorter than the cover.
  // The carousel's cards are wider so their covers are 12% larger too (94 → 105).
  smallBookCard: { ...bookCard, width: 131 },
  ownRow: { ...bookCard, alignItems: 'center' },
  cardTitle: { color: PR.heading },
  // Book descriptions and authors: the body text's darker color and regular weight.
  cardBody: { color: PR.bodyStrong, fontWeight: '400' },
  factTitle: { color: PR.eyebrow },
  rose: { color: PR.rose },
  onRose: { color: PR.onRose },
  promoContainer: { backgroundColor: PR.card, borderWidth: 1, borderColor: PR.pinkBorder },
  promoCopyButton: { borderColor: PR.rose },
  promoCopyButtonActive: { backgroundColor: PR.rose },
});
