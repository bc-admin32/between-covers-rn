import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Image, Modal, Pressable, Linking, AppState,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { apiPost } from '../../../lib/api';
import {
  peekLounge, readSavedLounge, requestLounge, resetLoungeCache, setLoungeTermsAccepted,
} from '../../../lib/loungeCache';
import { useGuest } from '../../../lib/useGuest';
import type { CommunityRead } from '../../../lib/communityRead';
import { spacing, radius, colors } from '../../../lib/theme';
import { formatFullDate, formatWeekRange } from '../../../lib/dateUtils';
import { hasLayoutField, setActiveCozyLayout, useActiveCozyLayout } from '../../../lib/cozyLayout';
import { withoutBold } from '../../../lib/plainText';
import { shareAgainText } from '../../../lib/confessions';
import { checkReplies } from '../../../lib/repliesSwitch';
import { useLightStatusBarWhileFocused } from '../../../lib/statusBarTone';
import { usePopupOpen } from '../../../lib/popups';
import LinesEntryRow from '../../../components/lines/LinesEntryRow';
import PillowTalk from '../../../components/playroom/PillowTalk';
import { IRIS_AVATAR } from '../../../lib/irisAvatar';

const BC_LOGO = 'https://mvdesign-app-assets.s3.us-east-1.amazonaws.com/backgrounds/logo.png';
const SUPPORT_EMAIL = 'support@betweencovers.app';

const IRIS_TEACUP = 'https://mvdesign-app-assets.s3.us-east-1.amazonaws.com/Iris/teacup.png';
export type PollOption = { id: string; label: string; votes?: number; voteCount?: number };
export type Section =
  // allowsAnonymous: admin's "Allow Anonymous Posts" for that discussion.
  | { type: 'PRIMARY_THREAD'; sk: string; threadId: string; sectionHeaderLabel?: string | null; title: string; description: string; ctaLabel: string; buttonLabel?: string | null; isHot: boolean; replyCount?: number; allowsAnonymous?: boolean }
  | { type: 'SECONDARY_THREAD'; sk: string; threadId: string; sectionHeaderLabel?: string | null; title: string; description: string; ctaLabel: string; buttonLabel?: string | null; isHot: boolean; replyCount?: number; allowsAnonymous?: boolean }
  | { type: 'IRIS_THOUGHT'; sk: string; title: string; body: string; ctaLabel: string; isHot: boolean; threadId?: string | null; replyCount?: number }
  | { type: 'POLL'; sk: string; pollId: string; question: string; options: PollOption[]; totalVotes: number; hasVoted: boolean; selectedOptionId: string | null; isHot: boolean }
  | { type: 'MONTHLY_PROMPT'; promptId: string; title: string; body: string; submissionsOpen: boolean; closesAt: string | null; submissionCount: number; userHasSubmitted: boolean; userSubmission: string | null; nextPostAt?: string | null; isHot: boolean; anonymous?: boolean }
  // Month-long discussion of the Cozy Book of the Month, opened by Iris.
  | CommunityRead;
// Sections are always looked up by type (sections.find), so a type this build
// doesn't know about is simply never rendered.

type LoungeData = {
  // layout follows the live Cozy month: "playroom" shows Pillow Talk.
  active: { weekId: string; startDate: string; endDate: string; sections: Section[]; layout?: string; tiles?: Record<string, boolean> } | null;
  archivePreview: { weekId: string; startDate: string; endDate: string }[];
  // Weeks that ended in the last 30 days, newest first (Pillow Talk's
  // past-weeks link shows only when there are some).
  archiveRecent?: { weekId: string; startDate: string; endDate: string }[];
  loungeTermsAcceptedAt?: string | null;
  // Set by the /guest/lounge/resolve mirror. Guests never see the terms
  // prompt (loungeTermsAcceptedAt is always null for them).
  isGuest?: boolean;
  // Populated when the current user has been temporarily restricted from
  // Lounge participation by an admin. The backend /lounge/resolve handler
  // must surface these from the user's DDB row for the restricted view to
  // render — without them, restricted users see the normal empty state.
  loungeSuspended?: boolean;
  loungeSuspendedUntil?: string | null;
};

// The kept /lounge/resolve copy (memory + phone) lives in lib/loungeCache so
// the PlayRoom home can start the fetch. resetLoungeCache is re-exported here
// because signOut() and landAfterAuth import it from this route.
export { resetLoungeCache };

function Divider() {
  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerStar}>✦</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

export default function LoungeScreen() {
  const router = useRouter();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<LoungeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [pollSubmitting, setPollSubmitting] = useState(false);
  const [pollResult, setPollResult] = useState<{ options: PollOption[]; totalVotes: number; selectedOptionId: string } | null>(null);
  const [eulaModal, setEulaModal] = useState(false);
  usePopupOpen(eulaModal);
  const [eulaAccepting, setEulaAccepting] = useState(false);
  // The live month's switch, shared with every screen (lib/cozyLayout.ts).
  const layout = useActiveCozyLayout();

  // Pillow Talk opened from a PlayRoom tile carries ?from=playroom. Cleared
  // when the tab loses focus, so tapping the Lounge tab later shows no back.
  const navigation = useNavigation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromPlayroom = from === 'playroom';
  useFocusEffect(
    useCallback(() => () => {
      if (fromPlayroom) navigation.setParams({ from: undefined } as never);
    }, [fromPlayroom, navigation])
  );
  const backToPlayroom = useCallback(() => {
    router.navigate('/(tabs)/cozy' as any);
  }, [router]);

  // The poll on screen, so a new week's poll drops last week's vote state.
  const pollIdRef = useRef<string | null>(null);
  const applyPoll = useCallback((d: LoungeData) => {
    const poll = d.active?.sections.find((s) => s.type === 'POLL') as Extract<Section, { type: 'POLL' }> | undefined;
    const pollId = poll?.pollId ?? null;
    if (pollId !== pollIdRef.current) {
      pollIdRef.current = pollId;
      setPollResult(null);
      setSelectedOption(null);
    }
    if (poll?.hasVoted && poll.selectedOptionId) setSelectedOption(poll.selectedOptionId);
  }, []);

  // /lounge/resolve. Runs on mount, each time the Lounge tab regains focus and
  // when the app comes back with the Lounge on screen, so a new week (or a
  // Classic ↔ PlayRoom switch) shows without restarting the app. A failed
  // refetch keeps what's on screen.
  // True once any Lounge content (memory, saved copy or fresh) is on screen.
  // A failed refresh then keeps it instead of switching to the error view.
  const shownRef = useRef(false);

  const fetchLounge = useCallback(async () => {
    try {
      const fresh = await requestLounge<LoungeData>();
      // Signed out (or a guest signed in) while this was in flight: dropped.
      if (!fresh) return;
      shownRef.current = true;
      setData(fresh);
      setError(null);
      if (hasLayoutField(fresh.active)) setActiveCozyLayout(fresh.active.layout);
      if (!fresh.loungeTermsAcceptedAt && !fresh.isGuest) setEulaModal(true);
      applyPoll(fresh);
    } catch {
      // Only when nothing is on screen; a saved copy that arrives later
      // clears it (below).
      if (!shownRef.current) setError("Couldn't load the lounge right now.");
    } finally {
      setLoading(false);
    }
  }, [applyPoll]);

  useEffect(() => {
    // Show kept data immediately so the screen is never blank: memory if
    // this launch has it (e.g. fetched by the PlayRoom home), else the copy
    // saved on the phone (until the fetch below answers).
    const kept = peekLounge<LoungeData>();
    if (kept) {
      shownRef.current = true;
      setData(kept);
      applyPoll(kept);
      setLoading(false);
    } else {
      readSavedLounge<LoungeData>().then((saved) => {
        if (!saved || peekLounge()) return; // none, or the fetch already answered
        shownRef.current = true;
        setData(saved);
        setError(null);
        applyPoll(saved);
        setLoading(false);
      });
    }
    fetchLounge();
  }, [fetchLounge, applyPoll]);

  // So The Confessional already knows whether replies are on.
  useFocusEffect(useCallback(() => { checkReplies(); }, []));

  // The first focus is the mount, which the effect above already loads.
  const hasFocusedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (hasFocusedRef.current) fetchLounge();
      hasFocusedRef.current = true;
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') fetchLounge();
      });
      return () => sub.remove();
    }, [fetchLounge])
  );

  // The EULA Modal renders above the navigator stack, so pushing /legal/document
  // while it's visible would put the doc *behind* the modal. Instead we close
  // the modal before navigating, then re-open it here on focus return — but only
  // if terms are still unaccepted. handleEulaAccept clears that flag, so once
  // the user accepts, the modal won't reappear.
  useFocusEffect(
    useCallback(() => {
      if (data && !data.loungeTermsAcceptedAt && !data.isGuest) {
        setEulaModal(true);
      }
    }, [data])
  );

  // Dark status bar icons while the Lounge (Classic or Pillow Talk) is on
  // screen; its page is light. Off while the terms sheet's dark overlay is up.
  // The Lounge and Pillow Talk are light (the app's dark icons); light icons
  // only while the dark terms overlay is up.
  useLightStatusBarWhileFocused(eulaModal);

  const handleEulaAccept = async () => {
    setEulaAccepting(true);
    try {
      const res = await apiPost<{ loungeTermsAcceptedAt?: string }>('/legal/accept', {
        context: 'lounge',
        appVersion: Constants.expoConfig?.version ?? 'unknown',
      });
      const acceptedAt = res?.loungeTermsAcceptedAt ?? new Date().toISOString();
      // Update both local state and the module-level cache so the modal
      // doesn't re-fire if the component remounts before the next API refresh.
      setData((prev) => prev ? { ...prev, loungeTermsAcceptedAt: acceptedAt } : prev);
      setLoungeTermsAccepted(acceptedAt);
      setEulaModal(false);
    } catch {
      // keep modal open on failure
    } finally {
      setEulaAccepting(false);
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    if (pollSubmitting) return;
    if (requireAccount('vote', { source: 'poll_vote' })) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedOption(optionId);
    setPollSubmitting(true);
    try {
      const res = await apiPost('/lounge/poll/vote', { pollId, optionId });
      setPollResult(res);
    } catch {} finally {
      setPollSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (data?.loungeSuspended) {
    const returnDate = data.loungeSuspendedUntil ? formatFullDate(data.loungeSuspendedUntil) : '';
    return (
      <View style={[styles.container, styles.restrictedContainer, { paddingTop: insets.top }]}>
        <Image source={{ uri: BC_LOGO }} style={styles.restrictedLogo} resizeMode="contain" />
        <Text style={styles.restrictedHeadline}>Pause on the Lounge for now. 🤍</Text>
        <Text style={styles.restrictedReturn}>
          {returnDate ? `Your access will return on ${returnDate}.` : 'Your access will return shortly.'}
        </Text>
        <Text style={styles.restrictedBody}>
          You'll still have access to the rest of Between Covers — including your library, Iris, and personalized recommendations.
        </Text>
        <View style={styles.restrictedDivider} />
        <Text style={styles.restrictedSupport}>
          Questions? Email{' '}
          <Text
            style={styles.restrictedSupportLink}
            onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            suppressHighlighting
          >
            {SUPPORT_EMAIL}
          </Text>
        </Text>
      </View>
    );
  }

  if (error || !data?.active) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl }]}>
        <Text style={styles.errorText}>{error ?? "Nothing's brewing this week — check back soon."}</Text>
      </View>
    );
  }

  const { active } = data;
  const primary = active.sections.find((s) => s.type === 'PRIMARY_THREAD') as Extract<Section, { type: 'PRIMARY_THREAD' }> | undefined;
  const secondary = active.sections.find((s) => s.type === 'SECONDARY_THREAD') as Extract<Section, { type: 'SECONDARY_THREAD' }> | undefined;
  const iris = active.sections.find((s) => s.type === 'IRIS_THOUGHT') as Extract<Section, { type: 'IRIS_THOUGHT' }> | undefined;
  const poll = active.sections.find((s) => s.type === 'POLL') as Extract<Section, { type: 'POLL' }> | undefined;
  const monthly = active.sections.find((s) => s.type === 'MONTHLY_PROMPT') as Extract<Section, { type: 'MONTHLY_PROMPT' }> | undefined;
  const shareAgain = shareAgainText(monthly?.nextPostAt);
  const bookClub = active.sections.find((s) => s.type === 'BOOK_CLUB') as Extract<Section, { type: 'BOOK_CLUB' }> | undefined;

  const hasVoted = poll?.hasVoted || !!pollResult;
  const pollOptions = pollResult?.options ?? poll?.options ?? [];
  const pollTotal = pollResult?.totalVotes ?? poll?.totalVotes ?? 0;
  const votedOptionId = pollResult?.selectedOptionId ?? poll?.selectedOptionId ?? selectedOption;

  // EULA gate — shown once until user accepts community terms. Shared by the
  // classic Lounge and Pillow Talk.
  const eulaGate = (
      <Modal visible={eulaModal} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.eulaOverlay}>
          <View style={styles.eulaSheet}>
            <View style={styles.eulaHandle} />
            <Text style={styles.eulaTitle}>Before You Jump In ✦</Text>
            <Text style={styles.eulaBody}>
              The Lounge is a space for our community to connect over the books and stories we love.
              {'\n\n'}
              By participating you agree to our{' '}
              <Text
                style={styles.eulaLink}
                onPress={() => {
                  setEulaModal(false);
                  // Brief delay so the modal dismiss animation completes before
                  // navigation; otherwise the new route may render before the
                  // Modal is fully torn down (causing the same z-index conflict).
                  setTimeout(() => {
                    router.push('/legal/document?doc=community-guidelines' as any);
                  }, 300);
                }}
                suppressHighlighting
              >
                Community Guidelines
              </Text>
              {' '}— keep it kind, keep it real, and keep it Between Covers.
              {'\n\n'}
              We reserve the right to remove content or suspend accounts that violate these guidelines.
            </Text>
            <TouchableOpacity
              style={[styles.eulaAcceptBtn, eulaAccepting && styles.eulaAcceptBtnDisabled]}
              onPress={handleEulaAccept}
              disabled={eulaAccepting}
            >
              <Text style={styles.eulaAcceptBtnText}>{eulaAccepting ? 'Saving…' : 'I Agree — Let\'s Go'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
  );

  // PlayRoom months get Pillow Talk; everything below is the classic Lounge.
  if (layout === 'playroom') {
    return (
      <View style={styles.pillowTalkRoot}>
      {/* Opened from a PlayRoom tile (?from=playroom): a top bar with a back
          button to the PlayRoom. Pillow Talk is the Lounge tab's own page, so
          there's no screen to go back to — it switches back to the Cozy tab. */}
      <PillowTalk
        onBack={fromPlayroom ? backToPlayroom : undefined}
        gate={eulaGate}
        week={active}
        hasRecentWeeks={(data.archiveRecent?.length ?? 0) > 0}
        primary={primary}
        secondary={secondary}
        iris={iris}
        poll={poll}
        monthly={monthly}
        bookClub={bookClub}
        pollState={{
          hasVoted, options: pollOptions, totalVotes: pollTotal, votedOptionId,
          selectedOption, submitting: pollSubmitting,
          onSelect: setSelectedOption, onVote: handleVote,
        }}
      />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {eulaGate}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.weekLabel}>{formatWeekRange(active.startDate, active.endDate)}</Text>
          <Text style={styles.title}>The Lounge</Text>
          <Text style={styles.subtitle}>Come sit with us.</Text>
          <TouchableOpacity
            style={styles.archiveButton}
            onPress={() => router.push('/(tabs)/lounge/archive' as any)}
          >
            <Text style={styles.archiveButtonText}>View Past Discussions</Text>
          </TouchableOpacity>
        </View>

        <Divider />

        {/* BOOK CLUB — month-long discussion of the Book of the Month. The
            book rides along in the route so the thread screen can show it.
            Guests see it too; replying goes through the thread screen's
            sign-up gate. */}
        {bookClub?.threadId && bookClub.book && (
          <View style={[styles.card, styles.bookClubCard]}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardLabel}>Community Read</Text>
              {!bookClub.isOpen && <Text style={styles.cardFooterNote}>Discussion closed</Text>}
            </View>
            <View style={styles.bookClubBook}>
              {bookClub.book.coverUrl ? (
                <Image source={{ uri: bookClub.book.coverUrl }} style={styles.bookClubCover} />
              ) : (
                <View style={[styles.bookClubCover, styles.bookClubCoverEmpty]}><Text>📖</Text></View>
              )}
              <View style={styles.bookClubBookText}>
                <Text style={styles.bookClubEyebrow}>Book of the Month</Text>
                <Text style={styles.bookClubTitle} numberOfLines={2}>{bookClub.book.title}</Text>
                <Text style={styles.bookClubAuthor} numberOfLines={1}>by {bookClub.book.author}</Text>
              </View>
            </View>
            {!!bookClub.body && (
              <Text style={styles.cardDescription} numberOfLines={4}>
                <Text style={styles.bookClubOpenerBy}>{bookClub.authorName ?? 'Iris'}: </Text>
                {withoutBold(bookClub.body)}
              </Text>
            )}
            <View style={styles.cardFooter}>
              <Text style={styles.cardFooterNote}>
                {bookClub.replyCount > 0
                  ? `💬 ${bookClub.replyCount} ${bookClub.replyCount === 1 ? 'reply' : 'replies'}`
                  : ''}
              </Text>
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => router.push(
                  `/lounge/thread?id=${encodeURIComponent(bookClub.threadId)}&kind=book_club` +
                  `&bookWorkId=${encodeURIComponent(bookClub.book.workId)}` +
                  `&bookTitle=${encodeURIComponent(bookClub.book.title)}` +
                  `&bookAuthor=${encodeURIComponent(bookClub.book.author)}` +
                  `&bookCover=${encodeURIComponent(bookClub.book.coverUrl ?? '')}` as any
                )}
              >
                <Text style={styles.primaryButtonText}>{bookClub.isOpen ? 'Join the discussion' : 'Read the discussion'}</Text>
              </TouchableOpacity>
            </View>
            <LinesEntryRow workId={bookClub.book.workId} style={{ marginTop: spacing.md }} />
          </View>
        )}

        {/* PRIMARY THREAD */}
        {primary && (
          <View style={styles.card}>
            {(!!primary.sectionHeaderLabel || primary.isHot) && (
              <View style={styles.cardHeader}>
                {!!primary.sectionHeaderLabel && <Text style={styles.cardLabel}>{primary.sectionHeaderLabel}</Text>}
                {primary.isHot && <View style={styles.hotBadge}><Text style={styles.hotBadgeText}>🔥 Hot</Text></View>}
              </View>
            )}
            <Text style={styles.cardTitle} selectable>{primary.title}</Text>
            <Text style={styles.cardDescription} selectable>{primary.description}</Text>
            <View style={styles.cardFooter}>
              <Text style={styles.cardFooterNote}>
                {typeof primary.replyCount === 'number' && primary.replyCount > 0
                  ? `💬 ${primary.replyCount} ${primary.replyCount === 1 ? 'reply' : 'replies'}`
                  : ''}
              </Text>
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => router.push(`/lounge/thread?id=${encodeURIComponent(primary.threadId)}` as any)}
              >
                <Text style={styles.primaryButtonText}>Spill Your Thoughts</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* SECONDARY THREAD */}
        {secondary && (
          <View style={styles.card}>
            {(!!secondary.sectionHeaderLabel || secondary.isHot) && (
              <View style={styles.cardHeader}>
                {!!secondary.sectionHeaderLabel && <Text style={styles.cardLabel}>{secondary.sectionHeaderLabel}</Text>}
                {secondary.isHot && <View style={styles.hotBadge}><Text style={styles.hotBadgeText}>🔥 Hot</Text></View>}
              </View>
            )}
            <Text style={styles.cardTitle} selectable>{secondary.title}</Text>
            <Text style={styles.cardDescription} selectable>{secondary.description}</Text>
            <TouchableOpacity
              style={styles.outlineButton}
              onPress={() => router.push(`/lounge/thread?id=${encodeURIComponent(secondary.threadId)}` as any)}
            >
              <Text style={styles.outlineButtonText}>Add Yours to the Mix</Text>
            </TouchableOpacity>
            {typeof secondary.replyCount === 'number' && secondary.replyCount > 0 && (
              <Text style={styles.pollVoteCount}>
                {secondary.replyCount} {secondary.replyCount === 1 ? 'reply' : 'replies'} ✦
              </Text>
            )}
          </View>
        )}

        {/* IRIS THOUGHT */}
        {iris && (
          <View style={[styles.card, styles.irisCard]}>
            <View style={styles.irisHeader}>
              <TouchableOpacity onPress={() => router.push('/iris/chat?from=lounge' as any)} accessibilityRole="button" accessibilityLabel="Chat with Iris">
                <Image source={{ uri: IRIS_AVATAR }} style={styles.irisAvatar} />
              </TouchableOpacity>
              <View style={styles.irisHeaderText}>
                <Text style={styles.irisLabel}>Iris Has Thoughts</Text>
                <Text style={styles.irisTitle} selectable>{iris.title}</Text>
              </View>
            </View>
            <Text style={styles.cardDescription} selectable>{iris.body}</Text>
            <View style={styles.irisCardFooter}>
              <View style={styles.irisReplyRow}>
                <Image source={{ uri: IRIS_TEACUP }} style={styles.irisReplyIcon} resizeMode="contain" />
                <Text style={styles.cardFooterNote}>
                  {typeof iris.replyCount === 'number' && iris.replyCount > 0
                    ? `${iris.replyCount} ${iris.replyCount === 1 ? 'reply' : 'replies'}`
                    : ''}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.irisCtaButton}
                onPress={() => iris?.threadId && router.push(
                  `/lounge/iris-thoughts?id=${encodeURIComponent(iris.threadId)}&title=${encodeURIComponent(iris.title ?? '')}&prompt=${encodeURIComponent(iris.body ?? '')}` as any
                )}
              >
                <Text style={styles.primaryButtonText}>{iris.ctaLabel}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* POLL */}
        {poll && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardLabel}>Weekly Poll</Text>
              {poll.isHot && <View style={styles.hotBadge}><Text style={styles.hotBadgeText}>🔥 Hot</Text></View>}
            </View>
            <Text style={styles.cardTitle} selectable>{poll.question}</Text>
            <View style={styles.pollOptions}>
              {pollOptions.map((option) => {
                const isSelected = votedOptionId === option.id;
                const count = (option as any).voteCount ?? option.votes ?? 0;
                const pct = hasVoted && pollTotal > 0 ? Math.round((count / pollTotal) * 100) : null;

                if (hasVoted) {
                  const safePct = pct ?? 0;
                  return (
                    <View key={option.id} style={styles.pollResultRow}>
                      <View style={styles.pollResultHeader}>
                        <View style={styles.pollResultLeft}>
                          {isSelected && <View style={styles.pollResultDot} />}
                          <Text style={[styles.pollResultLabel, isSelected && styles.pollResultLabelSelected]}>
                            {option.label}
                          </Text>
                        </View>
                        <Text style={[styles.pollResultPct, isSelected && styles.pollResultPctSelected]} numberOfLines={1}>
                          {safePct}%
                        </Text>
                      </View>
                      <View style={styles.pollBar}>
                        <View style={[styles.pollBarFill, { flex: safePct, backgroundColor: isSelected ? '#B83255' : '#C4A882' }]} />
                        <View style={{ flex: 100 - safePct }} />
                      </View>
                    </View>
                  );
                }

                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.pollOption, isSelected && styles.pollOptionSelected]}
                    onPress={() => setSelectedOption(option.id)}
                  >
                    <View style={[styles.pollRadio, isSelected && styles.pollRadioSelected]}>
                      {isSelected && <View style={styles.pollRadioDot} />}
                    </View>
                    <View style={styles.pollOptionTextWrap}>
                      <Text style={styles.pollOptionText}>{option.label}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {!hasVoted ? (
              <TouchableOpacity
                style={[styles.primaryButton, { marginTop: spacing.md }, (!selectedOption || pollSubmitting) && styles.primaryButtonDisabled]}
                onPress={() => selectedOption && handleVote(poll.pollId, selectedOption)}
                disabled={!selectedOption || pollSubmitting}
              >
                <Text style={styles.primaryButtonText}>{pollSubmitting ? 'Casting…' : 'Cast My Vote'}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.pollVoteCount}>{pollTotal} votes cast ✦</Text>
            )}
          </View>
        )}

        {/* MONTHLY PROMPT */}
        {monthly && (
          <>
            <Divider />
            <View style={[styles.card, styles.monthlyCard]}>
              <Text style={styles.monthlyLabel}>Confessions</Text>
              {monthly.isHot && (
                <View style={styles.monthlyHotBadge}>
                  <Text style={styles.monthlyHotBadgeText}>🔥 Hot</Text>
                </View>
              )}
              <Text style={styles.monthlyTitle} selectable>{monthly.title}</Text>
              <Text style={styles.monthlyBody} selectable>{monthly.body}</Text>
              <Text style={styles.monthlyCount}>{monthly.submissionCount} confessions so far ✦</Text>
              <View style={styles.monthlyDivider} />

              {monthly.userHasSubmitted ? (
                <View>
                  {shareAgain ? (
                    <>
                      <Text style={styles.monthlySharedLabel}>You've shared today's confession ✦</Text>
                      <Text style={styles.monthlyShareAgain}>{shareAgain}</Text>
                    </>
                  ) : (
                    <Text style={styles.monthlyYoursLabel}>Your confession ✦</Text>
                  )}
                  <View style={styles.monthlySubmission}>
                    <Text style={styles.monthlySubmissionText}>"{monthly.userSubmission}"</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.monthlyOutlineButton}
                    onPress={() => router.push(`/(tabs)/lounge/monthly?promptId=${monthly.promptId}` as any)}
                  >
                    <Text style={styles.monthlyOutlineButtonText}>Read Everyone's</Text>
                  </TouchableOpacity>
                </View>
              ) : monthly.submissionsOpen ? (
                <View style={styles.monthlyButtonRow}>
                  <TouchableOpacity
                    style={styles.monthlyPrimaryButton}
                    onPress={() => router.push(`/(tabs)/lounge/monthly/submit?promptId=${monthly.promptId}` as any)}
                  >
                    <Text style={styles.monthlyPrimaryButtonText}>Drop My Confession</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.monthlyOutlineButton}
                    onPress={() => router.push(`/(tabs)/lounge/monthly?promptId=${monthly.promptId}` as any)}
                  >
                    <Text style={styles.monthlyOutlineButtonText}>Read Them All</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.monthlyButtonRow}>
                  <Text style={styles.monthlyClosedText}>Submissions closed</Text>
                  <TouchableOpacity
                    style={styles.monthlyOutlineButton}
                    onPress={() => router.push(`/(tabs)/lounge/monthly?promptId=${monthly.promptId}` as any)}
                  >
                    <Text style={styles.monthlyOutlineButtonText}>Read Them All</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </>
        )}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0EDE4' },
  pillowTalkRoot: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xl },
  header: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.md, paddingHorizontal: spacing.lg },
  weekLabel: { fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', color: '#C4A882', fontFamily: 'Nunito_700Bold', marginBottom: spacing.sm },
  title: { fontSize: 52, color: '#1A1A2E', fontFamily: 'Nunito_800ExtraBold_Italic', lineHeight: 56 },
  subtitle: { fontSize: 17, color: '#6A5550', fontFamily: 'Nunito_400Regular_Italic', marginTop: spacing.sm },
  archiveButton: { marginTop: spacing.lg, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 8, borderWidth: 1, borderColor: '#C4A882' },
  archiveButtonText: { fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '600', color: '#B09A7E' },
  divider: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 28, marginVertical: spacing.lg },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#C4A882', opacity: 0.5 },
  dividerStar: { marginHorizontal: spacing.sm, color: '#C4A882', fontSize: 12 },
  card: { marginHorizontal: spacing.md, marginBottom: spacing.sm, backgroundColor: '#FDFAF6', borderRadius: 20, padding: spacing.lg, borderWidth: 1, borderColor: '#DDD5C4' },
  irisCard: { backgroundColor: '#FDFAF6', borderColor: '#E8D5E5' },
  bookClubCard: { borderColor: '#E8B4C3' },
  bookClubBook: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  bookClubCover: { width: 64, height: 96, borderRadius: 8, backgroundColor: '#E6EAF0' },
  bookClubCoverEmpty: { alignItems: 'center', justifyContent: 'center' },
  bookClubBookText: { flex: 1, justifyContent: 'center' },
  bookClubEyebrow: { fontSize: 9, letterSpacing: 1.4, textTransform: 'uppercase', color: '#B83255', fontFamily: 'Nunito_700Bold', marginBottom: 4 },
  bookClubTitle: { fontSize: 18, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 23 },
  bookClubAuthor: { fontSize: 12, color: '#6A5550', marginTop: 2 },
  bookClubOpenerBy: { fontFamily: 'Nunito_700Bold', color: '#9B6B9B' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  cardLabel: { fontSize: 9, letterSpacing: 1.8, textTransform: 'uppercase', color: '#B09A7E', fontFamily: 'Nunito_700Bold' },
  hotBadge: { backgroundColor: '#FFE5E5', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  hotBadgeText: { fontSize: 10, fontWeight: '700', color: '#B83255' },
  cardTitle: { fontSize: 23, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 28, marginBottom: spacing.sm },
  cardDescription: { fontSize: 13, color: '#6A5550', lineHeight: 20, marginBottom: spacing.md },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  irisCardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  irisReplyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  irisReplyIcon: { width: 18, height: 18 },
  irisCtaButton: { backgroundColor: '#B83255', borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10 },
  cardFooterNote: { fontSize: 11, color: '#B09A7E' },
  primaryButton: { backgroundColor: '#B83255', borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10 },
  primaryButtonDisabled: { backgroundColor: '#D4B5BF' },
  primaryButtonText: { fontSize: 12, fontWeight: '600', color: '#fff', letterSpacing: 0.5 },
  outlineButton: { borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10, borderWidth: 1, borderColor: '#B83255', alignItems: 'center' },
  outlineButtonText: { fontSize: 12, fontWeight: '600', color: '#B83255', letterSpacing: 0.5 },
  irisHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  irisAvatar: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', borderWidth: 2, borderColor: '#E8D5E5' },
  irisHeaderText: { flex: 1 },
  irisLabel: { fontSize: 9, letterSpacing: 1.8, textTransform: 'uppercase', color: '#9B6B9B', fontFamily: 'Nunito_700Bold' },
  irisTitle: { fontSize: 19, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 24 },
  pollOptions: { gap: spacing.sm, marginBottom: spacing.sm },
  pollOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: '#DDD5C4', backgroundColor: '#fff' },
  pollOptionSelected: { borderColor: '#B83255', backgroundColor: 'rgba(184,50,85,0.06)' },
  pollRadio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: '#B83255', alignItems: 'center', justifyContent: 'center' },
  pollRadioSelected: { backgroundColor: '#B83255', borderColor: '#B83255' },
  pollRadioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  pollOptionTextWrap: { flex: 1, minWidth: 0 },
  pollOptionText: { fontSize: 13, color: '#3A2C28' },
  pollResultRow: { marginBottom: spacing.sm, overflow: 'hidden' },
  pollResultHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  pollResultLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, minWidth: 0 },
  pollResultDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#B83255', flexShrink: 0 },
  pollResultLabel: { fontSize: 13, color: '#3A2C28', flex: 1, minWidth: 0 },
  pollResultLabelSelected: { color: '#B83255', fontWeight: '700' },
  pollResultPct: { fontSize: 12, fontWeight: '600', color: '#B09A7E', flexShrink: 0, minWidth: 44, textAlign: 'right' },
  pollResultPctSelected: { color: '#B83255' },
  pollBar: { height: 8, borderRadius: 4, backgroundColor: '#F0EDE4', overflow: 'hidden', flexDirection: 'row' },
  pollBarFill: { height: 8 },
  pollVoteCount: { textAlign: 'center', fontSize: 11, color: '#B09A7E', marginTop: spacing.md },
  monthlyCard: { backgroundColor: '#1A1A2E', borderColor: '#C4A882' },
  monthlyLabel: { fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', fontFamily: 'Nunito_700Bold', color: '#C4A882', marginBottom: spacing.sm },
  monthlyHotBadge: { backgroundColor: 'rgba(184,50,85,0.25)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start', marginBottom: spacing.sm },
  monthlyHotBadgeText: { fontSize: 10, fontWeight: '700', color: '#F5A3BC' },
  monthlyTitle: { fontSize: 28, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 34, marginBottom: spacing.sm },
  monthlyBody: { fontSize: 13, color: 'rgba(253,250,246,0.6)', lineHeight: 20, marginBottom: spacing.sm },
  monthlyCount: { fontSize: 11, color: 'rgba(196,168,130,0.8)', marginBottom: spacing.md },
  monthlyDivider: { height: 0.5, backgroundColor: 'rgba(196,168,130,0.3)', marginBottom: spacing.md },
  monthlyYoursLabel: { fontSize: 11, color: 'rgba(196,168,130,0.8)', marginBottom: spacing.sm },
  monthlySharedLabel: { fontSize: 14, lineHeight: 20, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
  monthlyShareAgain: { fontSize: 14, lineHeight: 20, color: 'rgba(253,250,246,0.85)', fontFamily: 'Nunito_400Regular', marginBottom: spacing.sm },
  monthlySubmission: { backgroundColor: 'rgba(253,250,246,0.07)', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md, borderWidth: 0.5, borderColor: 'rgba(196,168,130,0.2)' },
  monthlySubmissionText: { fontSize: 13, fontStyle: 'italic', color: 'rgba(253,250,246,0.75)', lineHeight: 20 },
  monthlyButtonRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  monthlyPrimaryButton: { backgroundColor: '#B83255', borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10 },
  monthlyPrimaryButtonText: { fontSize: 12, fontWeight: '600', color: '#fff', letterSpacing: 0.5 },
  monthlyOutlineButton: { borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  monthlyOutlineButtonText: { fontSize: 12, fontWeight: '600', color: '#C4A882', letterSpacing: 0.5 },
  monthlyClosedText: { fontSize: 11, color: 'rgba(196,168,130,0.6)', alignSelf: 'center' },
  errorText: { fontSize: 14, color: '#6A5550', textAlign: 'center' },
  eulaOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  eulaSheet: {
    backgroundColor: '#FDFAF6', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: spacing.lg, paddingBottom: 48,
  },
  eulaHandle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: '#DDD5C4',
    alignSelf: 'center', marginBottom: spacing.lg,
  },
  eulaTitle: { fontSize: 22, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', marginBottom: spacing.md },
  eulaBody: { fontSize: 14, color: '#6A5550', fontFamily: 'Nunito_400Regular', lineHeight: 22, marginBottom: spacing.lg },
  eulaLink: { color: '#B83255', fontFamily: 'Nunito_600SemiBold', textDecorationLine: 'underline' },
  eulaAcceptBtn: {
    backgroundColor: '#B83255', borderRadius: 999, paddingVertical: 14,
    alignItems: 'center',
  },
  eulaAcceptBtnDisabled: { backgroundColor: '#DDD5C4' },
  eulaAcceptBtnText: { fontSize: 15, color: '#fff', fontFamily: 'Nunito_700Bold' },
  restrictedContainer: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl },
  restrictedLogo: { width: 140, height: 67, marginBottom: spacing.lg, opacity: 0.85 },
  restrictedHeadline: {
    fontSize: 26,
    fontFamily: 'Cormorant_700Bold_Italic',
    color: '#0F2A48',
    textAlign: 'center',
    lineHeight: 32,
    marginBottom: spacing.lg,
  },
  restrictedReturn: {
    fontSize: 16,
    color: '#9c8f7e',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.lg,
  },
  restrictedBody: {
    fontSize: 14,
    color: '#B0A597',
    textAlign: 'center',
    lineHeight: 21,
    paddingHorizontal: spacing.md,
  },
  restrictedDivider: {
    height: 1,
    width: 60,
    backgroundColor: 'rgba(15,42,72,0.12)',
    marginVertical: spacing.xl,
  },
  restrictedSupport: {
    fontSize: 13,
    color: '#9c8f7e',
    textAlign: 'center',
  },
  restrictedSupportLink: {
    color: '#0F2A48',
    textDecorationLine: 'underline',
  },
});