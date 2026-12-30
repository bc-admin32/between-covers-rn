import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, Image, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { CaretLeft } from '../../components/icons';
import FloatingBackButton from '../../components/FloatingBackButton';
import VerdictRating, { Verdict } from '../../components/rating/VerdictRating';
import RatingInfoButton from '../../components/rating/RatingInfoButton';
import TagBookModal from '../../components/tag/TagBookModal';
import LinesEntryRow from '../../components/lines/LinesEntryRow';
import AffiliateDisclosure from '../../components/AffiliateDisclosure';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { useLightStatusBarWhileFocused } from '../../lib/statusBarTone';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet, apiPost, apiPatch, apiDelete, hasSession } from '../../lib/api';
import { getGuestBook, saveGuestBook, updateGuestBookStatus, removeGuestBook } from '../../lib/guest';
import { useGuest } from '../../lib/useGuest';
import { track } from '../../lib/analytics';
import { useBookOfMonthKey } from '../../lib/cozyLayout';
import { takeLibraryChange } from '../../lib/linesStore';
import { LIBRARY_STATUSES, LIBRARY_STATUS_LABELS, type LibraryStatus } from '../../lib/libraryStatus';
import { maybeRequestReview } from '../../lib/reviewPrompt';
import { getFinishedBookPromptEnabled } from '../../lib/finishedBookPromptPreference';
import { spacing, radius, colors } from '../../lib/theme';
import {
  getRetailerCTA,
  RETAILERS,
  RETAILER_PROFILE_ID,
  type RetailerKey,
  type RetailerCTAFields,
} from '../../lib/retailerCta';
import { TRIGGERS, prettifyEnum, type RatingKey } from '../../lib/tagTaxonomy';
import { IRIS_AVATAR } from '../../lib/irisAvatar';
import { ratingSummaryLine, type RatingSummary } from '../../lib/ratingSummary';

type BookDetailResponse = {
  preferredRetailer: string | null;
  work: {
    workId: string;
    title: string;
    primaryAuthor: string;
    coverUrl: string | null;
    synopsis?: string | null;
    series?: string | null;
    // Work-level content warnings (libraryDetailGet returns these on the work).
    // Distinct from libraryItem.userTriggers, which are the user's own tags.
    triggers?: string[] | null;
  } & RetailerCTAFields;
  libraryItem: {
    status: LibraryStatus;
    // Personal library rating, in the uppercase tag-taxonomy domain
    // (RatingKey). Distinct from the lowercase community Verdict used by
    // userCommunityRating / VerdictRating. Read/written only by TagBookModal.
    rating: RatingKey | null;
    userSpiceLevel: string | null;
    userTriggers: string[];
    userTropes: string[];
    userTaggedAt: string | null;
    finishedAt: string | null;
  } | null;
  ratingSummary: RatingSummary | null;
  userCommunityRating: string | null;
};

// Work-level content warnings arrive as taxonomy keys. Prefer the TRIGGERS
// taxonomy's human label; fall back to prettifying an unrecognized enum key.
function triggerLabel(key: string): string {
  return TRIGGERS.find((t) => t.key === key)?.label ?? prettifyEnum(key);
}

export default function BookDetailsScreen() {
  const router = useRouter();
  // Navy cover area at the top: light status-bar icons.
  useLightStatusBarWhileFocused();
  const insets = useSafeAreaInsets();
  const { workId } = useLocalSearchParams<{ workId: string }>();

  const handleBack = () => router.back();

  const [data, setData] = useState<BookDetailResponse | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [savedStatus, setSavedStatus] = useState<string | null>(null);
  // Status taps update the buttons at once; the writes go to the server one
  // at a time through writeChain. The last tap wins: a queued change that a
  // newer tap has replaced is skipped. confirmedStatus is what the server (or
  // the guest store) last accepted, null while the book isn't saved; a failed
  // write puts the buttons back to it.
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  const tapSeq = useRef(0);
  const confirmedStatus = useRef<LibraryStatus | null>(null);
  const addStarted = useRef(false);
  const [userCommunityRating, setUserCommunityRating] = useState<Verdict | null>(null);
  const [ratingSummary, setRatingSummary] = useState<RatingSummary | null>(null);
  const [savingRating, setSavingRating] = useState(false);
  const [tagModalVisible, setTagModalVisible] = useState(false);
  const { requireAccount } = useGuest();
  const bookOfMonthKey = useBookOfMonthKey(workId);

  useEffect(() => {
    async function load() {
      try {
        const res = await apiGet<BookDetailResponse>(`/library/${workId}`);
        // Guest responses always have libraryItem: null — overlay the
        // on-device save, if any.
        if (!(await hasSession())) {
          const saved = await getGuestBook(workId);
          if (saved) {
            res.libraryItem = {
              status: saved.status,
              rating: null,
              userSpiceLevel: null,
              userTriggers: [],
              userTropes: [],
              userTaggedAt: null,
              finishedAt: null,
            };
          }
        }
        confirmedStatus.current = res.libraryItem?.status ?? null;
        setData(res);
        setUserCommunityRating((res.userCommunityRating as Verdict) ?? null);
        setRatingSummary(res.ratingSummary ?? null);
      } catch {
        setData(null);
      } finally {
        setLoaded(true);
      }
    }
    if (workId) load();
    else setLoaded(true);
  }, [workId]);

  // Back from Between the Lines after tapping out (or undoing it): the server
  // changed this book's library status, so read it again.
  useFocusEffect(useCallback(() => {
    if (!workId || !takeLibraryChange(workId)) return;
    const seq = tapSeq.current;
    apiGet<BookDetailResponse>(`/library/${workId}`)
      .then((res) => {
        // A status she has tapped since wins.
        if (seq !== tapSeq.current) return;
        confirmedStatus.current = res.libraryItem?.status ?? null;
        setData((prev) => (prev ? { ...prev, libraryItem: res.libraryItem } : prev));
      })
      .catch(() => {});
  }, [workId]));

  function enqueueWrite(task: () => Promise<void>) {
    const next = writeChain.current.then(task);
    writeChain.current = next.catch(() => {});
  }

  function showShelfError() {
    Alert.alert("Couldn't update your shelf", 'Please try again.');
  }

  // Shows the status on the buttons (null: back to "Add to Library").
  function showStatus(status: LibraryStatus | null) {
    setData((prev) => {
      if (!prev) return prev;
      if (!status) return { ...prev, libraryItem: null };
      return prev.libraryItem
        ? { ...prev, libraryItem: { ...prev.libraryItem, status } }
        : prev;
    });
  }

  // Finished: the tag / rating prompt and the store-review prompt, once the
  // server has accepted it. Tagging (PATCH /library/:workId) needs an account.
  async function afterFinished(guest: boolean) {
    if (guest) return;
    if (await getFinishedBookPromptEnabled()) setTagModalVisible(true);
    // Native prompt only — never gates anything here, and iOS/Android's own
    // throttling means this is safe to call without our own frequency cap
    // (see lib/reviewPrompt.ts). Independent of the tag-modal preference.
    maybeRequestReview();
  }

  function handleAddToLibrary(status: LibraryStatus) {
    if (!data?.work || addStarted.current) return;
    const work = data.work;
    addStarted.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    const seq = ++tapSeq.current;
    // At once: the "in your library" buttons, with this status.
    setSavedStatus(status);
    setData((prev) =>
      prev
        ? {
            ...prev,
            libraryItem: {
              status,
              rating: null,
              userSpiceLevel: null,
              userTriggers: [],
              userTropes: [],
              userTaggedAt: null,
              finishedAt: status === 'FINISHED' ? new Date().toISOString() : null,
            },
          }
        : prev,
    );
    // Never skipped: later status taps wait for it (their PATCH needs the book saved).
    enqueueWrite(async () => {
      const guest = !(await hasSession());
      try {
        if (guest) {
          // Saved on-device; lib/guest flushes it via this same /library/add
          // payload after sign-up.
          await saveGuestBook({
            workId: work.workId,
            title: work.title,
            primaryAuthor: work.primaryAuthor,
            coverUrl: work.coverUrl,
            status,
            triggers: work.triggers ?? undefined,
          });
        } else {
          await apiPost('/library/add', {
            workId: work.workId,
            title: work.title,
            primaryAuthor: work.primaryAuthor,
            coverUrl: work.coverUrl,
            status,
          });
        }
      } catch {
        // Not saved: back to "Add to Library", and drop any status taps
        // queued behind it.
        tapSeq.current += 1;
        confirmedStatus.current = null;
        addStarted.current = false;
        setSavedStatus(null);
        showStatus(null);
        showShelfError();
        return;
      }
      confirmedStatus.current = status;
      track('book_added_to_library', { workId: work.workId, status });
      if (status === 'FINISHED' && seq === tapSeq.current) await afterFinished(guest);
    });
  }

  function updateStatus(status: LibraryStatus) {
    if (data?.libraryItem?.status === status) return;
    const seq = ++tapSeq.current;
    showStatus(status);
    enqueueWrite(async () => {
      // A newer tap replaced this one; its own write follows.
      if (seq !== tapSeq.current) return;
      const from = confirmedStatus.current;
      // The add failed, or this is already what the server has.
      if (from === null || from === status) return;
      const guest = !(await hasSession());
      try {
        if (guest) await updateGuestBookStatus(workId, status);
        else await apiPatch(`/library/${workId}`, { status });
      } catch {
        // Only put it back if nothing newer was tapped meanwhile.
        if (seq === tapSeq.current) {
          showStatus(confirmedStatus.current);
          showShelfError();
        }
        return;
      }
      confirmedStatus.current = status;
      track('book_status_changed', { workId, from, to: status });
      if (status === 'FINISHED' && from !== 'FINISHED' && seq === tapSeq.current) {
        await afterFinished(guest);
      }
    });
  }

  async function removeFromLibrary() {
    Alert.alert('Remove Book', 'Remove this book from your library?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          try {
            // Let any status change still being sent land first, so the
            // remove can't arrive before the add.
            await writeChain.current;
            if (await hasSession()) await apiDelete(`/library/${workId}`);
            else await removeGuestBook(workId);
            handleBack();
          } catch {
            Alert.alert('Something went wrong', 'Could not remove this book. Please try again.');
          }
        },
      },
    ]);
  }

  async function handleVerdictChange(value: Verdict) {
    if (savingRating) return;
    if (requireAccount('rate', { source: 'book_rate' })) return;
    if (value === 'chefs_kiss') await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    else if (value === 'trash') await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    else await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    setUserCommunityRating(value);
    setSavingRating(true);
    try {
      const res = await apiPost<{ ratingSummary: RatingSummary | null }>('/library/rate', { workId, verdict: value });
      if (res.ratingSummary) setRatingSummary(res.ratingSummary);
    } catch {}
    setSavingRating(false);
  }

  async function handleRetailerClick(
    retailer: RetailerKey,
    url: string,
    validationStatus: string | null,
    isFallback: boolean,
  ) {
    const profileId = RETAILER_PROFILE_ID[retailer];
    track('retailer_cta_tapped', {
      workId: data?.work.workId,
      retailer: profileId,
      validationStatus,
      isFallback,
    });
    if (await hasSession()) {
      try { await apiPatch('/profile', { preferredRetailer: profileId }); } catch {}
    }
    // Backend builds the full retailer URL (including any affiliate tags
    // and deep links). Frontend opens whatever URL it receives.
    await WebBrowser.openBrowserAsync(url);
  }

  if (!loaded) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!workId || !data) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.unavailableHeader}>
          <TouchableOpacity style={styles.unavailableBack} onPress={() => handleBack()}>
            <CaretLeft size={20} color="#0F2A48" weight="bold" />
          </TouchableOpacity>
        </View>
        <View style={styles.unavailableBody}>
          <Text style={styles.unavailableTitle}>Book unavailable</Text>
          <Text style={styles.unavailableSubtitle}>
            We couldn't load the details for this book right now.
          </Text>
          {workId ? (
            <TouchableOpacity
              style={styles.unavailableRemove}
              onPress={() =>
                Alert.alert('Remove Book', 'Remove this book from your library?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove', style: 'destructive',
                    onPress: async () => {
                      try {
                        if (await hasSession()) await apiDelete(`/library/${workId}`);
                        else await removeGuestBook(workId);
                        handleBack();
                      } catch {
                        Alert.alert('Something went wrong', 'Could not remove this book. Please try again.');
                      }
                    },
                  },
                ])
              }
            >
              <Text style={styles.unavailableRemoveText}>Remove from Library</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => handleBack()} style={styles.unavailableBackLink}>
            <Text style={styles.unavailableBackLinkText}>← Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const { work, libraryItem } = data;
  const retailerCTAs = RETAILERS
    .map((key) => ({ key, cta: getRetailerCTA(work, key) }))
    .filter((r): r is { key: RetailerKey; cta: Extract<ReturnType<typeof getRetailerCTA>, { visible: true }> } => r.cta.visible);
  const preferredRetailerKey =
    retailerCTAs.find((r) => RETAILER_PROFILE_ID[r.key] === data.preferredRetailer)?.key
    ?? retailerCTAs[0]?.key;
  const ratingLine = ratingSummaryLine(ratingSummary);

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      {/* Back stays on screen while the page scrolls: same spot as before
          (safe area + 12, 20 from the left), now outside the ScrollView. */}
      <FloatingBackButton fallbackHref="/(tabs)/home" offsetTop={12} style={{ left: 20 }} />
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* HERO */}
        <View style={styles.hero}>
          {work.coverUrl && (
            <Image
              source={{ uri: work.coverUrl }}
              style={StyleSheet.absoluteFill}
              blurRadius={18}
            />
          )}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,42,72,0.3)' }]} />

          <View style={styles.coverContainer}>
            {work.coverUrl ? (
              <Image source={{ uri: work.coverUrl }} style={styles.cover} />
            ) : (
              <View style={[styles.cover, styles.noCover]}>
                <Text style={styles.noCoverText}>No cover</Text>
              </View>
            )}
          </View>
        </View>

        {/* CONTENT */}
        <View style={styles.content}>

          {/* TITLE */}
          <View style={styles.titleSection}>
            <Text style={styles.title} selectable>{work.title}</Text>
            {work.series && <Text style={styles.series} selectable>{work.series}</Text>}
            <Text style={styles.author} selectable>{work.primaryAuthor}</Text>
          </View>

          {/* This month's Book of the Month, and last month's. */}
          {!!workId && bookOfMonthKey && <LinesEntryRow workId={workId} style={styles.linesRow} />}

          {/* LIBRARY STATUS */}
          {libraryItem ? (
            <View style={styles.statusSection}>
              <View style={styles.statusButtons}>
                {LIBRARY_STATUSES.map((status) => (
                  <TouchableOpacity
                    key={status}
                    style={[styles.statusButton, libraryItem.status === status && styles.statusButtonActive]}
                    onPress={() => updateStatus(status)}
                  >
                    <Text style={[styles.statusButtonText, libraryItem.status === status && styles.statusButtonTextActive]}>
                      {LIBRARY_STATUS_LABELS[status]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity onPress={removeFromLibrary} style={styles.removeButton}>
                <Text style={styles.removeText}>Remove from Library</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.addSection}>
              <Text style={styles.sectionLabel}>Add to Library</Text>
              <View style={styles.statusButtons}>
                {LIBRARY_STATUSES.map((status) => (
                  <TouchableOpacity
                    key={status}
                    style={[styles.statusButton, savedStatus === status && styles.statusButtonActive]}
                    onPress={() => handleAddToLibrary(status)}
                  >
                    <Text style={[styles.statusButtonText, savedStatus === status && styles.statusButtonTextActive]}>
                      {savedStatus === status ? '✓ ' : ''}{LIBRARY_STATUS_LABELS[status]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <View style={styles.divider} />

          {/* SYNOPSIS */}
          {work.synopsis && (
            <>
              <Text style={styles.sectionLabel}>Synopsis</Text>
              <Text style={styles.synopsis}>{work.synopsis}</Text>
              <View style={styles.divider} />
            </>
          )}

          {/* CONTENT WARNINGS — detail page only (removed from cards). Labeled
              and legible, distinct from the compact card pill treatment. */}
          {work.triggers && work.triggers.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>Content Warnings</Text>
              <View style={styles.cwRow}>
                {work.triggers.map((t) => (
                  <View key={t} style={styles.cwBadge}>
                    <Text style={styles.cwBadgeText}>{triggerLabel(t)}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.divider} />
            </>
          )}

          {/* COMMUNITY RATING */}
          <View style={styles.ratingSection}>
            <View style={styles.ratingCard}>
              {/* "😍 72% Obsessed · 14 ratings"; the prompt until the first rating. */}
              {ratingLine ? (
                <Text style={styles.ratingText}>{ratingLine}</Text>
              ) : (
                <Text style={styles.ratingEmpty}>Be the first to rate this ✨</Text>
              )}
            </View>

            <View style={styles.verdictHeadingRow}>
              <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>{userCommunityRating ? 'Your Verdict' : "What's the Verdict?"}</Text>
              <RatingInfoButton />
            </View>
            <VerdictRating
              value={userCommunityRating}
              onChange={savingRating ? undefined : handleVerdictChange}
            />
          </View>

          <View style={styles.divider} />

          {/* TAG THIS BOOK */}
          {libraryItem && (
            <>
              <View style={styles.tagSection}>
                <TouchableOpacity
                  style={styles.tagButton}
                  onPress={() => { if (!requireAccount('rate', { source: 'book_rate' })) setTagModalVisible(true); }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.tagButtonText}>
                    {libraryItem.userTaggedAt ? 'Edit tags' : 'Tag this book'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.divider} />
            </>
          )}

          {/* PURCHASE */}
          {retailerCTAs.length > 0 && (
            <View style={styles.purchaseSection}>
              <Text style={styles.sectionLabel}>Purchase</Text>
              <View style={styles.retailerButtons}>
                {retailerCTAs.map(({ key, cta }) => {
                  const isPreferred = key === preferredRetailerKey;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[styles.retailerButton, isPreferred && styles.retailerButtonActive]}
                      onPress={() => handleRetailerClick(key, cta.url, cta.validationStatus, cta.isFallback)}
                    >
                      <Text style={[styles.retailerText, isPreferred && styles.retailerTextActive]}>
                        {cta.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {retailerCTAs.length > 0 && <AffiliateDisclosure />}

          <View style={{ height: spacing.xl }} />
        </View>
      </ScrollView>

      {libraryItem && (
        <TagBookModal
          visible={tagModalVisible}
          onClose={() => setTagModalVisible(false)}
          workId={work.workId}
          bookTitle={work.title}
          initialValues={{
            rating: libraryItem.rating,
            userSpiceLevel: libraryItem.userSpiceLevel as any,
            userTriggers: (libraryItem.userTriggers ?? []) as any,
            userTropes: (libraryItem.userTropes ?? []) as any,
          }}
          onSaved={(changes) => {
            setData((prev) => {
              if (!prev || !prev.libraryItem) return prev;
              return {
                ...prev,
                libraryItem: {
                  ...prev.libraryItem,
                  ...changes,
                  userTaggedAt: new Date().toISOString(),
                },
              };
            });
          }}
        />
      )}

      {/* IRIS FAB */}
      <TouchableOpacity
        style={[styles.irisFab, { bottom: 100 + insets.bottom }]}
        onPress={() => router.push(`/iris/chat?from=library/details&bookTitle=${encodeURIComponent(work.title)}&author=${encodeURIComponent(work.primaryAuthor)}` as any)}
      >
        <Image
          source={{ uri: IRIS_AVATAR }}
          style={[styles.irisFabImage, styles.irisFabRing]}
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0EDE4' },
  hero: { height: 300, overflow: 'hidden', backgroundColor: '#0F2A48' },


    backButton: {
    position: 'absolute',
    left: 20,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: { color: '#fff', fontSize: 18, fontWeight: '600' },
  coverContainer: {
    position: 'absolute',
    bottom: -48,
    alignSelf: 'center',
    width: 130,
    height: 195,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#0F2A48',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.4,
    shadowRadius: 48,
    elevation: 10,
  },
  cover: { width: 130, height: 195 },
  noCover: { backgroundColor: '#D7E2E9', alignItems: 'center', justifyContent: 'center' },
  noCoverText: { fontSize: 12, color: '#A9C0D4', fontStyle: 'italic' },
  content: { backgroundColor: '#F0EDE4', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 64, paddingHorizontal: spacing.lg, marginTop: -1 },
  linesRow: { marginBottom: spacing.lg },
  titleSection: { alignItems: 'center', marginBottom: spacing.lg },
  title: { fontSize: 28, fontWeight: '600', fontStyle: 'italic', color: '#0F2A48', textAlign: 'center', lineHeight: 34 },
  series: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', color: '#A9C0D4', marginTop: 4 },
  author: { fontSize: 12, fontWeight: '300', color: '#9c8f7e', letterSpacing: 1, textTransform: 'uppercase', marginTop: 4 },
  statusSection: { marginBottom: spacing.lg },
  addSection: { marginBottom: spacing.lg },
  statusButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 8 },
  statusButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(15,42,72,0.07)' },
  statusButtonActive: { backgroundColor: '#B83255' },
  statusButtonText: { fontSize: 11, fontWeight: '700', color: '#0F2A48', letterSpacing: 0.5 },
  statusButtonTextActive: { color: '#fff' },
  removeButton: { alignItems: 'center', marginTop: 4 },
  removeText: { fontSize: 11, color: 'rgba(184,50,85,0.7)', textDecorationLine: 'underline' },
  sectionLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase', color: '#A9C0D4', marginBottom: spacing.sm },
  verdictHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.sm },
  divider: { height: 1, backgroundColor: 'rgba(15,42,72,0.08)', marginVertical: spacing.lg },
  synopsis: { fontSize: 17, color: '#0F2A48', lineHeight: 30, marginBottom: spacing.md },
  cwRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  cwBadge: { backgroundColor: 'rgba(184,50,85,0.06)', borderWidth: 1, borderColor: 'rgba(184,50,85,0.22)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  cwBadgeText: { fontSize: 12, fontWeight: '600', color: '#B83255' },
  ratingSection: { marginBottom: spacing.md },
  ratingCard: { backgroundColor: 'rgba(15,42,72,0.04)', borderWidth: 1, borderColor: 'rgba(15,42,72,0.07)', borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
  ratingText: { fontSize: 18, color: '#0F2A48', lineHeight: 26, fontStyle: 'italic' },
  ratingEmpty: { fontSize: 18, fontStyle: 'italic', color: '#A9C0D4' },
  verdictRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  verdictButton: { height: 48, borderRadius: radius.md, backgroundColor: 'rgba(15,42,72,0.05)', alignItems: 'center', justifyContent: 'center' },
  verdictButtonActive: { backgroundColor: 'rgba(184,50,85,0.15)', borderWidth: 1.5, borderColor: '#B83255' },
  verdictEmoji: { fontSize: 22 },
  tagSection: { marginBottom: spacing.md, alignItems: 'stretch' },
  tagButton: {
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#B83255',
    backgroundColor: 'rgba(184,50,85,0.06)',
    alignItems: 'center',
  },
  tagButtonText: { fontSize: 12, fontWeight: '700', color: '#B83255', letterSpacing: 0.5 },
  purchaseSection: { marginBottom: spacing.md },
  retailerButtons: { flexDirection: 'row', gap: 12 },
  retailerButton: { flex: 1, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: '#0F2A48', alignItems: 'center' },
  retailerButtonActive: { backgroundColor: '#0F2A48' },
  retailerText: { fontSize: 12, fontWeight: '700', color: '#0F2A48', letterSpacing: 0.5 },
  retailerTextActive: { color: '#fff' },
  notFound: { fontSize: 16, color: '#0F2A48', textAlign: 'center', marginTop: 40 },
  unavailableHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: 'rgba(15,42,72,0.08)' },
  unavailableBack: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(15,42,72,0.07)', alignItems: 'center', justifyContent: 'center' },
  unavailableBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  unavailableTitle: { fontSize: 20, fontWeight: '600', fontStyle: 'italic', color: '#0F2A48', textAlign: 'center' },
  unavailableSubtitle: { fontSize: 14, color: '#9c8f7e', textAlign: 'center', lineHeight: 21 },
  unavailableRemove: { marginTop: spacing.sm },
  unavailableRemoveText: { fontSize: 13, color: 'rgba(184,50,85,0.8)', textDecorationLine: 'underline' },
  unavailableBackLink: { marginTop: spacing.sm },
  unavailableBackLinkText: { fontSize: 13, color: '#6B9AB8' },
  irisFab: {
    position: 'absolute',
    right: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#0F2A48',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 6,
  },
  irisFabImage: { width: 48, height: 48, borderRadius: 24 },
  irisFabRing: {
    borderWidth: 4,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
});
