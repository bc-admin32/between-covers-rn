import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View, type ScrollViewInstance,
} from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import TalkCard from '../../../../../components/lounge/TalkCard';
import WhoAvatar from '../../../../../components/lounge/WhoAvatar';
import {
  REPLIES_ON, loadThread, reactToTalk, sendReply, setRepliesOpen, toggleTalkReaction, whoLabel,
  type TalkThread, type WhoChoice,
} from '../../../../../lib/confessionReplies';
import { timeAgo } from '../../../../../lib/dateUtils';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { radius, spacing } from '../../../../../lib/theme';
import { useGuest } from '../../../../../lib/useGuest';

const TRY_AGAIN = 'Something went wrong. Try again in a moment.';

// One confession and its replies.
export default function ConfessionRepliesRoute() {
  return REPLIES_ON ? <ConfessionReplies /> : <Redirect href="/(tabs)/lounge" />;
}

function ConfessionReplies() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const { requireAccount } = useGuest();
  const [thread, setThread] = useState<TalkThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Asked once, with their first reply here. Nothing is chosen for them: it
  // can show their name, and it can't be changed.
  const [choice, setChoice] = useState<WhoChoice | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => { loadThread(id ?? '').then(setThread).catch(() => setError(TRY_AGAIN)); }, [id]);

  const react = (emoji: string) => {
    if (requireAccount('react', { source: 'confession' })) return;
    setThread((t) => t && { ...t, talk: { ...t.talk, reactions: toggleTalkReaction(t.talk.reactions, emoji) } });
    reactToTalk(id, emoji).catch(() => {});
  };

  const canSend = !!text.trim() && !busy && !!(thread?.me || choice);
  const send = async () => {
    if (!canSend || requireAccount('reply', { source: 'confession' })) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await sendReply(id, text.trim(), choice);
      setThread((t) => t && { ...t, me: sent.who, replies: [...t.replies, sent] });
      setText('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch {
      setError(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };

  const toggleOpen = async () => {
    if (!thread || busy) return;
    const open = !thread.talk.repliesOpen;
    setBusy(true);
    setError(null);
    try {
      await setRepliesOpen(id, open);
      setThread((t) => t && { ...t, talk: { ...t.talk, repliesOpen: open } });
    } catch {
      setError(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };

  const whoOption = (value: WhoChoice, title: string, detail: string) => (
    <TouchableOpacity
      style={[styles.whoOption, choice === value && styles.whoOptionOn]}
      onPress={() => setChoice(value)}
      accessibilityRole="radio"
      accessibilityState={{ checked: choice === value }}
      accessibilityLabel={`${title}. ${detail}`}
    >
      <Text style={[styles.whoTitle, choice === value && styles.onGold]} numberOfLines={1}>{title}</Text>
      <Text style={[styles.whoDetail, choice === value && styles.onGold]}>{detail}</Text>
    </TouchableOpacity>
  );

  const talk = thread?.talk;
  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} maxFontSizeMultiplier={1.3}>{talk?.past ? 'Past Confession' : 'Confession'}</Text>
      </LoungeTopBar>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!talk || !thread ? (
          error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color="#C4A882" style={{ marginTop: spacing.xl }} />
        ) : (
          <>
            <TalkCard talk={talk} onReact={talk.past ? undefined : react} />

            {talk.isMine && !talk.past && talk.adviceWelcome && (
              <View style={styles.openRow}>
                <Text style={styles.openText}>{talk.repliesOpen ? 'Replies are open.' : 'You closed replies.'}</Text>
                <TouchableOpacity style={styles.openButton} onPress={toggleOpen} disabled={busy} accessibilityRole="button">
                  <Text style={styles.openButtonText}>{talk.repliesOpen ? 'Close replies' : 'Reopen replies'}</Text>
                </TouchableOpacity>
              </View>
            )}

            {thread.replies.map((r) => (
              <View key={r.id} style={styles.reply}>
                <WhoAvatar who={r.who} size={34} />
                <View style={styles.bubble}>
                  <Text style={styles.replyHead}>
                    <Text style={[styles.replyWho, r.who.kind === 'poster' && styles.replyPoster]}>{whoLabel(r.who)}</Text>
                    {r.isMine ? ' (you)' : ''}  {timeAgo(r.createdAt)}
                  </Text>
                  <Text style={styles.replyText}>{r.text}</Text>
                </View>
              </View>
            ))}
            {talk.adviceWelcome && talk.repliesOpen && !talk.past && thread.replies.length === 0 && (
              <Text style={styles.note}>{talk.isMine ? 'No replies yet.' : 'No replies yet. Yours could be the first.'}</Text>
            )}
          </>
        )}
      </ScrollView>

      {/* Outside the ScrollView, so it stays above the keyboard. */}
      {talk && thread && (talk.past || !talk.adviceWelcome || !talk.repliesOpen ? (
        // The Original Poster already has this beside Reopen.
        (talk.past || !talk.isMine) && (
          <View style={styles.footer}>
            <Text style={[styles.note, styles.center]}>
              {talk.past ? 'This is a past confession, so it can only be read.'
                : !talk.adviceWelcome ? 'Just venting. Reactions only.'
                : 'The Original Poster closed replies.'}
            </Text>
          </View>
        )
      ) : (
        <View style={styles.footer}>
          {thread.me ? (
            <View style={styles.asRow}>
              <WhoAvatar who={thread.me} size={24} />
              <Text style={styles.asText}>Replying as {whoLabel(thread.me)}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.asText}>How should you appear? You can't change it for this confession.</Text>
              <View style={styles.whoRow} accessibilityRole="radiogroup">
                {whoOption('character', 'As a character', 'Picked at random')}
                {whoOption('name', thread.myName, 'Your name')}
              </View>
            </>
          )}
          {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder="Write a reply…"
              placeholderTextColor="rgba(253,250,246,0.6)"
              style={styles.input}
            />
            <TouchableOpacity
              style={[styles.send, !canSend && styles.sendOff]}
              onPress={send}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSend }}
            >
              <Text style={styles.sendText}>{busy ? 'Sending…' : 'Reply'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </KeyboardAvoidingView>
  );
}

const PAGE_BG = '#1A1A2E';
const IVORY = '#FDFAF6';
const GOLD = '#C4A882';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  title: { fontSize: 24, lineHeight: 30, color: IVORY, fontFamily: 'Nunito_700Bold_Italic', flexShrink: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: 12 },
  note: { fontSize: 15, lineHeight: 22, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  center: { textAlign: 'center' },
  openRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  openText: { fontSize: 15, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  openButton: { minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: GOLD, paddingHorizontal: spacing.md },
  openButtonText: { fontSize: 15, color: GOLD, fontFamily: 'Nunito_700Bold' },
  reply: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  bubble: { flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.lg, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  replyHead: { fontSize: 12, lineHeight: 18, color: 'rgba(253,250,246,0.65)', fontFamily: 'Nunito_400Regular' },
  replyWho: { fontSize: 14, color: IVORY, fontFamily: 'Nunito_700Bold' },
  replyPoster: { color: GOLD },
  replyText: { fontSize: 15, lineHeight: 22, color: IVORY, fontFamily: 'Nunito_400Regular', marginTop: 2 },
  footer: { paddingHorizontal: spacing.md, paddingVertical: 12, gap: spacing.sm, backgroundColor: PAGE_BG, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  asRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  asText: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: IVORY, fontFamily: 'Nunito_600SemiBold' },
  whoRow: { flexDirection: 'row', gap: spacing.sm },
  whoOption: { flex: 1, minHeight: 52, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingHorizontal: 12, paddingVertical: 6 },
  whoOptionOn: { backgroundColor: GOLD, borderColor: GOLD },
  whoTitle: { fontSize: 15, lineHeight: 20, color: IVORY, fontFamily: 'Nunito_700Bold' },
  whoDetail: { fontSize: 13, lineHeight: 18, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  onGold: { color: PAGE_BG },
  error: { fontSize: 15, lineHeight: 22, color: '#F5A3BC', fontFamily: 'Nunito_400Regular' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1, minHeight: 46, maxHeight: 120, borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)',
    backgroundColor: 'rgba(253,250,246,0.07)', paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 16, lineHeight: 22, color: IVORY, fontFamily: 'Nunito_400Regular', textAlignVertical: 'top',
  },
  send: { minHeight: 46, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 18, backgroundColor: '#B83255' },
  sendOff: { backgroundColor: '#6A5969' },
  sendText: { fontSize: 15, color: '#FFFFFF', fontFamily: 'Nunito_700Bold' },
});
