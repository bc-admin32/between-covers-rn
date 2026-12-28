import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { apiGet } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { spacing, colors } from '../../../../lib/theme';
import { cozyMonthKey, setMonthThemes } from '../../../../lib/cozyLayout';
import { PR, prStyles, usePlayroom } from '../../../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import { findSpotlight, type AuthorSpotlight, type IndieSpotlight, type SpotlightSections } from '../../../../lib/spotlights';
import RoomHeader, { PlayRoomStatusStrip, ROOM_INTROS } from '../../../../components/playroom/RoomHeader';
import FloatingBackButton from '../../../../components/FloatingBackButton';
import { tileLabel } from '../../../../components/playroom/tiles';
import SpotlightContent from '../../../../components/spotlight/SpotlightContent';

// One spotlight's page. With `id` (from the Beyond the Covers Spotlight page)
// it shows that spotlight: this month's Author/Narrator Spotlight or one of
// the Indie & Newbie Authors. With no id it shows the main spotlight, as the
// Mind Behind the Magic card always has. The spotlight itself is
// SpotlightContent, shared with the Beyond the Covers page. PlayRoom months look
// like the other PlayRoom rooms: the wine room header, then the linen page
// (lib/playroomPage PR). Classic months look as before.

// Same key Cozy home writes (cozy/index.tsx) — read here for first paint.
const CACHE_KEY = 'bc_cozy_cache_v2';

type Month = { sections?: SpotlightSections | null };

// The spotlight a link asks for, from one month's sections.
function pick(sections: SpotlightSections | null | undefined, id: string | undefined) {
  if (id) return findSpotlight(sections, id);
  const main = sections?.authorSpotlight;
  return main ? { spotlight: main, indie: false } : null;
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

  const [spotlight, setSpotlight] = useState<AuthorSpotlight | IndieSpotlight | null>(null);
  const [isIndie, setIsIndie] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // PlayRoom: light status-bar icons on the wine strip (shown in every state).
  // Classic keeps the app's dark icons.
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

  // Loading and "not available": the linen page, with the wine strip behind
  // the status bar so the light icons stay readable.
  if ((loading && !spotlight) || error || !spotlight) {
    const busy = loading && !spotlight;
    return (
      <View style={[styles.container, playroom && prStyles.page, !playroom && { paddingTop: insets.top }]}>
        {playroom && <PlayRoomStatusStrip height={insets.top} />}
        <View style={[styles.centered, !busy && { paddingHorizontal: spacing.xl }]}>
          {busy ? (
            <ActivityIndicator color={playroom ? PR.rose : colors.primary} />
          ) : (
            <>
              <Text style={[styles.errorText, playroom && prStyles.body]}>Spotlight not available</Text>
              <TouchableOpacity style={[styles.backButton, playroom && wr.outline]} onPress={() => router.back()}>
                <Text style={[styles.backButtonText, playroom && prStyles.body]}>{backLabel}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, playroom && prStyles.page]}>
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
            showTheme={false}
            monthFromWeekId
            irisFrom="cozy/author"
            style={{ marginBottom: 0 }}
          />
        )}
        <SpotlightContent spotlight={spotlight} indie={isIndie} playroom={playroom} topInset={insets.top} />

        {/* SUGGEST A SPOTLIGHT — community submission entry */}
        <View style={styles.bodySection}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.submitCard, playroom && prStyles.card, playroom && wr.pinkOutline]}
            onPress={() => { if (!requireAccount('submission', { source: 'submissions' })) router.push('/submissions/author' as never); }}
          >
            <Text style={[styles.submitCardBody, playroom && wr.bodyStrong]}>
              Know an author or narrator we should spotlight?
            </Text>
            <Text style={[styles.submitCardCta, playroom && prStyles.eyebrow]}>Tell us →</Text>
          </TouchableOpacity>
        </View>

        {/* BACK */}
        <View style={styles.bodySection}>
          <TouchableOpacity style={[styles.backButton, playroom && wr.outline]} onPress={() => router.back()}>
            <Text style={[styles.backButtonText, playroom && prStyles.body]}>{backLabel}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F4F8' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  bodySection: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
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

// PlayRoom months: the back button's outline in the rooms' border color, and
// Beyond the Covers' light pink outline on the "Tell us" box.
const wr = StyleSheet.create({
  outline: { borderColor: PR.cardBorder },
  pinkOutline: { borderColor: PR.pinkBorder },
  bodyStrong: { color: PR.bodyStrong },
});
