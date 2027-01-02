import { useState, type ReactNode } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '../../lib/theme';
import { formatWeekRange } from '../../lib/dateUtils';
import { communityReadQuery } from '../../lib/communityRead';
import { CaretDown, CaretRight, CaretUp } from '../icons';
import { withoutBold } from '../../lib/plainText';
import { shareAgainText } from '../../lib/confessions';
import { LINES_TAGLINE, useOpenLines } from '../lines/LinesEntryRow';
import LoungeTopBar from '../lounge/LoungeTopBar';
import type { PollOption, Section } from '../../app/(tabs)/lounge/index';

// Pillow Talk: the Lounge tab's page in PlayRoom months. The Lounge screen
// keeps loading, the terms prompt, the suspended screen and poll voting, and
// hands this view the week's sections.

type Of<T extends Section['type']> = Extract<Section, { type: T }>;

export type PollState = {
  hasVoted: boolean;
  options: PollOption[];
  totalVotes: number;
  votedOptionId: string | null;
  selectedOption: string | null;
  submitting: boolean;
  onSelect: (optionId: string) => void;
  onVote: (pollId: string, optionId: string) => void;
};

// "😈 Unhinged & Unapologetic" → { emoji: "😈", title: "Unhinged & Unapologetic" }.
// The prompt has no emoji field; it's the start of the title. A first word
// with no letters or digits is taken as the emoji.
export function splitLeadingEmoji(raw: string): { emoji: string | null; title: string } {
  const m = /^(\S+)\s+([\s\S]+)$/.exec(raw.trim());
  if (m && !/[A-Za-z0-9À-ɏ]/.test(m[1])) return { emoji: m[1], title: m[2] };
  return { emoji: null, title: raw.trim() };
}

// Reply count line; null at 0 so the card shows nothing until someone replies.
function replies(n?: number): string | null {
  return typeof n === 'number' && n > 0 ? `💬 ${n} ${n === 1 ? 'reply' : 'replies'}` : null;
}

export default function PillowTalk({
  gate, week, hasRecentWeeks, primary, secondary, iris, poll, monthly, bookClub, pollState, onBack,
}: {
  gate: ReactNode;
  week: { startDate: string; endDate: string };
  hasRecentWeeks: boolean;
  primary?: Of<'PRIMARY_THREAD'>;
  secondary?: Of<'SECONDARY_THREAD'>;
  iris?: Of<'IRIS_THOUGHT'>;
  poll?: Of<'POLL'>;
  monthly?: Of<'MONTHLY_PROMPT'>;
  bookClub?: Of<'BOOK_CLUB'>;
  pollState: PollState;
  // Set when opened from a PlayRoom tile: shows the top bar with Back.
  onBack?: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // The Confessional's prompt is behind a tap.
  const [promptOpen, setPromptOpen] = useState(false);

  const openThread = (threadId: string) => router.push(`/lounge/thread?id=${encodeURIComponent(threadId)}` as any);
  const readConfessions = (promptId: string) =>
    router.push(`/(tabs)/lounge/monthly?promptId=${promptId}` as any);

  const prompt = monthly ? splitLeadingEmoji(monthly.title) : null;
  const shareAgain = shareAgainText(monthly?.nextPostAt);
  // Between the Lines is the way into the book whenever it's available. If it
  // isn't, the top card opens the Community Read discussion, which also gets its
  // full card at the bottom, so there's always one to join.
  const read = bookClub?.threadId && bookClub.book ? bookClub : null;
  const lines = useOpenLines(read?.book.workId ?? '');
  const openBookClub = () => { if (read) router.push(`/lounge/thread?${communityReadQuery(read)}` as any); };
  const discussions = [primary, secondary].filter((d): d is Of<'PRIMARY_THREAD'> | Of<'SECONDARY_THREAD'> => !!d);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {gate}
      {onBack && (
        <View style={styles.topBarWrap}>
          <LoungeTopBar color={PAGE_BG} tone="playroom" onPress={onBack} />
        </View>
      )}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.weekLabel}>{formatWeekRange(week.startDate, week.endDate)}</Text>
          <Text style={styles.heading} accessibilityRole="header">Pillow Talk</Text>
          {hasRecentWeeks && (
            <TouchableOpacity style={styles.pastButton} onPress={() => router.push('/(tabs)/lounge/archive?window=30' as any)}>
              <Text style={styles.pastButtonText}>Past Discussions</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* CURRENTLY READING TOGETHER. Until the server has answered, the book on its own. */}
        {read && (lines.open || lines.checking) && (
          <TouchableOpacity
            style={styles.readingCard}
            activeOpacity={0.85}
            onPress={lines.open ?? undefined}
            disabled={!lines.open}
            accessibilityRole="button"
            accessibilityLabel={`Currently reading together: ${read.book.title} by ${read.book.author}. Between the Lines. ${LINES_TAGLINE}`}
          >
            <View style={styles.readingBook}>
              {read.book.coverUrl ? (
                <Image source={{ uri: read.book.coverUrl }} style={styles.readingCover} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.readingCover, styles.stripCoverEmpty]} />
              )}
              <View style={styles.stripText}>
                <Text style={styles.eyebrow}>Currently Reading Together</Text>
                <Text style={styles.cardTitle}>{read.book.title}</Text>
                <Text style={styles.cardByline}>by {read.book.author}</Text>
              </View>
            </View>
            {lines.open && (
              <View style={styles.readingLines}>
                <View style={styles.stripText}>
                  <Text style={styles.readingLinesTitle}>Between the Lines</Text>
                  <Text style={styles.cardByline}>{LINES_TAGLINE}</Text>
                </View>
                <CaretRight size={16} color={ROSE} weight="bold" />
              </View>
            )}
          </TouchableOpacity>
        )}
        {read && !lines.open && !lines.checking && (
          <TouchableOpacity
            style={[styles.readingStrip, styles.stripMain]}
            activeOpacity={0.85}
            onPress={openBookClub}
            accessibilityRole="button"
            accessibilityLabel={`Currently reading together: ${read.book.title}. Open the discussion`}
          >
            {read.book.coverUrl ? (
              <Image source={{ uri: read.book.coverUrl }} style={styles.stripCover} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.stripCover, styles.stripCoverEmpty]} />
            )}
            <View style={styles.stripText}>
              <Text style={styles.eyebrow}>Currently Reading Together</Text>
              <Text style={styles.stripTitle} numberOfLines={1}>{read.book.title}</Text>
              <Text style={styles.stripLink}>{read.isOpen ? 'Join the discussion →' : 'Read the discussion →'}</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* THE CONFESSIONAL */}
        {monthly && prompt && (
          <View style={[styles.card, styles.confessional]}>
            <Text style={styles.eyebrowDark}>Pillow Talk presents</Text>
            <Text style={styles.confessionalTitle}>The Confessional</Text>
            <Text style={styles.confessionalTagline}>Some things are too good to keep to yourself.</Text>

            {/* The prompt, behind a tap. */}
            <TouchableOpacity
              style={styles.promptToggle}
              onPress={() => setPromptOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: promptOpen }}
            >
              <Text style={styles.promptToggleText}>{promptOpen ? 'Hide the prompt' : 'See the prompt'}</Text>
              {promptOpen ? <CaretUp size={14} color={GOLD} weight="bold" /> : <CaretDown size={14} color={GOLD} weight="bold" />}
            </TouchableOpacity>
            {promptOpen && (
              <View style={styles.promptBox}>
                {!!prompt.emoji && <Text style={styles.promptEmoji}>{prompt.emoji}</Text>}
                <Text style={styles.promptTitle} selectable>{prompt.title}</Text>
                <Text style={styles.promptBody} selectable>{monthly.body}</Text>
                {monthly.submissionsOpen && !monthly.userHasSubmitted && (
                  <Text style={styles.offPrompt}>Or forget the prompt. Tell us what's really on your mind.</Text>
                )}
              </View>
            )}

            {/* Two actions. After confessing, a short note replaces Spill. */}
            {monthly.userHasSubmitted ? (
              shareAgain ? (
                <>
                  <Text style={styles.closedText}>You've shared today's confession ✦</Text>
                  <Text style={styles.shareAgain}>{shareAgain}</Text>
                </>
              ) : (
                <Text style={styles.closedText}>You've shared your confession ✦</Text>
              )
            ) : monthly.submissionsOpen ? (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => router.push(`/(tabs)/lounge/monthly/submit?promptId=${monthly.promptId}` as any)}
              >
                <Text style={styles.primaryButtonText}>Spill Your Confession</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.closedText}>Confessions are closed right now.</Text>
            )}
            <TouchableOpacity style={styles.outlineButton} onPress={() => readConfessions(monthly.promptId)}>
              <Text style={styles.outlineButtonText}>Read the Confessions</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* IRIS HAS THOUGHTS */}
        {iris && (
          <TouchableOpacity
            style={[styles.card, styles.irisCard]}
            activeOpacity={0.85}
            disabled={!iris.threadId}
            onPress={() => iris.threadId && router.push(
              `/lounge/iris-thoughts?id=${encodeURIComponent(iris.threadId)}&title=${encodeURIComponent(iris.title ?? '')}&prompt=${encodeURIComponent(iris.body ?? '')}` as any
            )}
          >
            <Text style={styles.eyebrow}>Iris Has Thoughts</Text>
            <Text style={styles.cardTitle}>{iris.title}</Text>
            <Text style={styles.cardBody} numberOfLines={3}>{iris.body}</Text>
            {!!replies(iris.replyCount) && <Text style={styles.cardFoot}>{replies(iris.replyCount)}</Text>}
          </TouchableOpacity>
        )}

        {/* THIS WEEK'S PILLOW TALK */}
        {discussions.length > 0 && (
          <>
            <Text style={[styles.sectionHeading, styles.sectionHeadingWithSubtitle]}>This Week's Pillow Talk</Text>
            <Text style={styles.sectionSubtitle}>Good conversations. Different perspectives. A little oversharing.</Text>
            {discussions.map((d) => (
              <View key={d.threadId} style={[styles.card, styles.threadCard]}>
                {d.isHot && (
                  <View style={styles.hotRow}>
                    <View style={styles.hotBadge}><Text style={styles.hot}>🔥 Hot</Text></View>
                  </View>
                )}
                <Text style={styles.cardTitle}>{d.title}</Text>
                <Text style={styles.cardBody} numberOfLines={3}>{d.description}</Text>
                <View style={styles.cardFooterRow}>
                  {!!replies(d.replyCount) && <Text style={styles.cardFoot}>{replies(d.replyCount)}</Text>}
                  <TouchableOpacity style={styles.smallButton} onPress={() => openThread(d.threadId)}>
                    <Text style={styles.primaryButtonText}>{d.buttonLabel?.trim() || 'Join the Conversation'}</Text>
                  </TouchableOpacity>
                </View>
                {d.allowsAnonymous && <Text style={styles.anonNote}>🔒 Anonymous posting available</Text>}
              </View>
            ))}
          </>
        )}

        {/* WEEKLY POLL */}
        {poll && (
          <View style={[styles.card, styles.pollCard]}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.eyebrow}>Weekly Poll</Text>
              {poll.isHot && <View style={styles.hotBadge}><Text style={styles.hot}>🔥 Hot</Text></View>}
            </View>
            <Text style={styles.cardTitle}>{poll.question}</Text>
            <View style={styles.pollOptions}>
              {pollState.options.map((option) => {
                const isSelected = pollState.votedOptionId === option.id;
                if (pollState.hasVoted) {
                  const count = option.voteCount ?? option.votes ?? 0;
                  const pct = pollState.totalVotes > 0 ? Math.round((count / pollState.totalVotes) * 100) : 0;
                  return (
                    <View key={option.id} style={styles.pollResult}>
                      <View style={styles.pollResultHeader}>
                        <Text style={[styles.pollLabel, isSelected && styles.pollLabelSelected]}>{option.label}</Text>
                        <Text style={[styles.pollLabel, isSelected && styles.pollLabelSelected, styles.pollPct]} numberOfLines={1}>{pct}%</Text>
                      </View>
                      <View style={styles.pollBar}>
                        <View style={{ flex: pct, backgroundColor: isSelected ? ROSE : BODY, borderRadius: 4 }} />
                        <View style={{ flex: 100 - pct }} />
                      </View>
                    </View>
                  );
                }
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.pollOption, isSelected && styles.pollOptionSelected]}
                    onPress={() => pollState.onSelect(option.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected }}
                  >
                    <Text style={styles.pollLabel}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {!pollState.hasVoted ? (
              <TouchableOpacity
                style={[styles.primaryButton, (!pollState.selectedOption || pollState.submitting) && styles.buttonDisabled]}
                disabled={!pollState.selectedOption || pollState.submitting}
                onPress={() => pollState.selectedOption && pollState.onVote(poll.pollId, pollState.selectedOption)}
              >
                <Text style={styles.primaryButtonText}>{pollState.submitting ? 'Casting…' : 'Cast My Vote'}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.cardFoot}>{pollState.totalVotes} votes cast ✦</Text>
            )}
          </View>
        )}

        {/* COMMUNITY READ — last, only without Between the Lines */}
        {read && !lines.open && !lines.checking && (
          <TouchableOpacity style={[styles.card, styles.readCard]} activeOpacity={0.85} onPress={openBookClub} accessibilityRole="button">
            <View style={styles.cardHeaderRow}>
              <Text style={styles.eyebrow}>Community Read</Text>
              {!read.isOpen && <Text style={styles.cardFoot}>Discussion closed</Text>}
            </View>
            <Text style={styles.cardTitle}>{read.book.title}</Text>
            <Text style={styles.cardByline}>by {read.book.author}</Text>
            {!!read.body && (
              <Text style={styles.cardBody} numberOfLines={3}>
                {(read.authorName ?? 'Iris') + ': '}{withoutBold(read.body)}
              </Text>
            )}
            {!!replies(read.replyCount) && <Text style={styles.cardFoot}>{replies(read.replyCount)}</Text>}
          </TouchableOpacity>
        )}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </View>
  );
}

// Pillow Talk's colors. Kept here, not in playroomStyle.ts, so changing them
// doesn't touch The PlayRoom. Text and border colors are the Classic Lounge's
// (app/(tabs)/lounge/index.tsx).

// Backgrounds
const PAGE_BG = '#F0EDE4';
const CONFESSIONAL_BG = '#1A1A2E'; // the Classic Lounge's anonymous prompt card
const IRIS_BG = '#F5DDE3';
const THREAD_BG = '#FFFCF9';
const POLL_BG = '#E7E6EF';
const READ_BG = '#E3E9DF';

// Light page and cards
const INK = '#1A1A2E'; // headings and titles
const BODY = '#6A5550'; // body text, bylines, reply counts
const POLL_TEXT = '#3A2C28';
const ROSE = '#B83255'; // eyebrows, buttons, the picked poll option
const CARD_BORDER = '#DDD5C4';
const IRIS_BORDER = '#E8D5E5';
const READ_BORDER = '#E8B4C3';

// The Confessional (dark card)
const GOLD = '#C4A882';
const GOLD_80 = 'rgba(196,168,130,0.8)';
const IVORY = '#FDFAF6';
const IVORY_60 = 'rgba(253,250,246,0.6)';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  topBarWrap: { paddingTop: spacing.sm },
  scrollContent: { paddingBottom: spacing.xl },
  header: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.md, paddingHorizontal: spacing.lg },
  weekLabel: { fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', color: ROSE, fontFamily: 'Nunito_700Bold' },
  heading: { fontSize: 46, lineHeight: 52, textAlign: 'center', color: INK, fontFamily: 'Cormorant_700Bold_Italic', marginTop: spacing.sm },
  pastButton: { marginTop: spacing.md, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 7, borderWidth: 1, borderColor: GOLD },
  pastButtonText: { fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: BODY, fontFamily: 'Nunito_700Bold' },
  sectionHeading: { fontSize: 26, color: INK, fontFamily: 'Cormorant_700Bold_Italic', marginHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  card: { marginHorizontal: spacing.md, marginBottom: spacing.md, borderRadius: 20, padding: spacing.lg, borderWidth: 1, borderColor: CARD_BORDER },
  // Each section's own background, layered on `card`.
  confessional: { borderColor: GOLD, backgroundColor: CONFESSIONAL_BG },
  irisCard: { borderColor: IRIS_BORDER, backgroundColor: IRIS_BG },
  threadCard: { backgroundColor: THREAD_BG },
  pollCard: { backgroundColor: POLL_BG },
  readCard: { borderColor: READ_BORDER, backgroundColor: READ_BG },
  eyebrow: { fontSize: 10, letterSpacing: 2, textTransform: 'uppercase', color: ROSE, fontFamily: 'Nunito_700Bold' },
  readingCard: { marginHorizontal: spacing.md, marginBottom: spacing.md, borderRadius: 20, backgroundColor: READ_BG, borderWidth: 1, borderColor: READ_BORDER, paddingHorizontal: spacing.md },
  readingBook: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  readingCover: { width: 64, height: 96, borderRadius: 8 },
  readingLines: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: READ_BORDER },
  readingLinesTitle: { fontSize: 18, color: ROSE, fontFamily: 'Nunito_700Bold' },
  readingStrip: { marginHorizontal: spacing.md, marginBottom: spacing.md, borderRadius: 14, backgroundColor: READ_BG, borderWidth: 1, borderColor: READ_BORDER },
  stripMain: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  stripCover: { width: 36, height: 54, borderRadius: 4 },
  stripCoverEmpty: { backgroundColor: CARD_BORDER },
  stripText: { flex: 1 },
  stripTitle: { fontSize: 17, lineHeight: 21, color: INK, fontFamily: 'Cormorant_700Bold_Italic', marginTop: 2 },
  stripLink: { fontSize: 12, color: BODY, fontFamily: 'Nunito_700Bold', marginTop: 2 },
  eyebrowDark: { fontSize: 10, letterSpacing: 2, textTransform: 'uppercase', color: GOLD, fontFamily: 'Nunito_700Bold' },
  confessionalTitle: { fontSize: 34, lineHeight: 38, color: IVORY, fontFamily: 'Cormorant_700Bold_Italic', marginTop: 6 },
  confessionalTagline: { fontSize: 14, color: IVORY_60, fontFamily: 'Nunito_400Regular_Italic', marginTop: 4 },
  promptBox: { marginTop: spacing.sm, padding: spacing.md, borderRadius: 14, backgroundColor: 'rgba(253,240,244,0.06)' },
  promptEmoji: { fontSize: 30, marginBottom: 4 },
  promptTitle: { fontSize: 20, lineHeight: 25, color: IVORY, fontFamily: 'Nunito_700Bold' },
  promptBody: { fontSize: 15, lineHeight: 22, color: IVORY_60, fontFamily: 'Nunito_400Regular', marginTop: 6 },
  offPrompt: { fontSize: 14, lineHeight: 20, color: GOLD_80, fontFamily: 'Nunito_400Regular_Italic', marginTop: spacing.md },
  closedText: { fontSize: 13, color: GOLD_80, fontFamily: 'Nunito_600SemiBold', marginTop: spacing.md },
  shareAgain: { fontSize: 14, lineHeight: 20, color: 'rgba(253,250,246,0.85)', fontFamily: 'Nunito_400Regular', marginTop: 2 },
  promptToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md, alignSelf: 'flex-start', paddingVertical: 4 },
  promptToggleText: { fontSize: 13, color: GOLD, fontFamily: 'Nunito_700Bold' },
  primaryButton: { marginTop: spacing.md, borderRadius: 999, backgroundColor: ROSE, paddingVertical: 12, alignItems: 'center' },
  primaryButtonText: { fontSize: 14, color: '#fff', fontFamily: 'Nunito_700Bold' },
  outlineButton: { marginTop: spacing.sm, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingVertical: 11, alignItems: 'center' },
  outlineButtonText: { fontSize: 14, color: GOLD, fontFamily: 'Nunito_700Bold' },
  smallButton: { borderRadius: 999, backgroundColor: ROSE, paddingHorizontal: 16, paddingVertical: 9 },
  buttonDisabled: { opacity: 0.5 },
  // This Week's Pillow Talk: subtitle under the heading, Hot badge on the right
  // (no "Discussion 0X" label), anonymous note under the button.
  sectionHeadingWithSubtitle: { marginBottom: 2 },
  sectionSubtitle: { fontSize: 14, lineHeight: 20, color: BODY, fontFamily: 'Nunito_400Regular_Italic', marginHorizontal: spacing.lg, marginBottom: spacing.md },
  hotRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  anonNote: { fontSize: 12, color: BODY, fontFamily: 'Nunito_600SemiBold', textAlign: 'right', marginTop: spacing.sm },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 22, lineHeight: 27, color: INK, fontFamily: 'Cormorant_700Bold_Italic', marginTop: 6 },
  cardByline: { fontSize: 13, color: BODY, fontFamily: 'Nunito_600SemiBold', marginTop: 2 },
  cardBody: { fontSize: 15, lineHeight: 22, color: BODY, fontFamily: 'Nunito_400Regular', marginTop: spacing.sm },
  cardFoot: { fontSize: 12, color: BODY, fontFamily: 'Nunito_600SemiBold', marginTop: spacing.sm },
  hotBadge: { backgroundColor: '#FFE5E5', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  hot: { fontSize: 11, color: ROSE, fontFamily: 'Nunito_700Bold' },
  pollOptions: { marginTop: spacing.md, gap: spacing.sm },
  pollOption: { borderRadius: 12, borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: '#fff', paddingVertical: 12, paddingHorizontal: spacing.md },
  pollOptionSelected: { borderColor: ROSE, backgroundColor: 'rgba(184,50,85,0.06)' },
  pollLabel: { fontSize: 15, color: POLL_TEXT, fontFamily: 'Nunito_600SemiBold', flexShrink: 1 },
  pollLabelSelected: { color: ROSE, fontFamily: 'Nunito_700Bold' },
  // Never gives up width to a long option, so "43%" stays on one line.
  pollPct: { flexShrink: 0 },
  pollResult: { gap: 6 },
  pollResultHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  pollBar: { flexDirection: 'row', height: 8, borderRadius: 4, backgroundColor: PAGE_BG, overflow: 'hidden' },
});
