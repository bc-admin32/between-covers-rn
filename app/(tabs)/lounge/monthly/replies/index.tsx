import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View, type ScrollViewInstance,
} from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ConfessionSupportView from '../../../../../components/lounge/ConfessionSupportView';
import { LoadMoreReplies } from '../../../../../components/lounge/LoadMoreReplies';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import { ReplyAnchor, useReplyAnchor } from '../../../../../components/lounge/ReplyAnchor';
import TalkCard, { type TalkCardActions } from '../../../../../components/lounge/TalkCard';
import ReplyArrow from '../../../../../components/lounge/ReplyArrow';
import TalkReplyRow from '../../../../../components/lounge/TalkReplyRow';
import WhoAvatar from '../../../../../components/lounge/WhoAvatar';
import {
  COMMENT_DELETED_MESSAGE, POST_DELETED_TOAST, POST_HIDDEN_TOAST, confirmDeletePost,
} from '../../../../../components/lounge/deletePost';
import { useAutoLoad, useThreadReplies } from '../../../../../components/lounge/useThreadReplies';
import {
  isPast, toggleTalkReaction, withoutReplies,
  type ReplyAs, type Talk, type TalkIds, type TalkMe, type TalkReply,
} from '../../../../../lib/confessionModel';
import {
  MAX_REPLY, TRY_AGAIN, deleteReply, editReply, getReplies, hideReply, reactToReply, reactToTalk, sendReply,
  repliesOffMessage, setRepliesOpen, talkFailure, type TalkFailure, type TalkThread,
} from '../../../../../lib/confessionReplies';
import { draftFor, keepDraft, repliesState, turnRepliesOff, useRepliesScreen } from '../../../../../lib/repliesSwitch';
import { useLeaveWhenOff } from '../../../../../components/lounge/useLeaveWhenOff';
import type { ConfessionSupport } from '../../../../../lib/confessions';
import { routeParam } from '../../../../../lib/notificationRoutes';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { radius, spacing } from '../../../../../lib/theme';
import { useGuestRedirect } from '../../../../../lib/useGuest';

const GONE = "This confession isn't available anymore.";
// From a notification: read at most this many pages to find the reply.
const FIND_MAX_PAGES = 10;

// One confession and its replies.
export default function ConfessionRepliesRoute() {
  const params = useLocalSearchParams<{ promptId?: string; submissionSk?: string; replyId?: string }>();
  const promptId = routeParam(params.promptId);
  const submissionSk = routeParam(params.submissionSk);
  // Replies need an account.
  const waiting = useGuestRedirect('reply', 'confession');
  const on = useRepliesScreen();
  useLeaveWhenOff(on, promptId ? `/(tabs)/lounge/monthly?promptId=${encodeURIComponent(promptId)}` : '/(tabs)/lounge');
  if (!promptId || !submissionSk) return <Redirect href="/(tabs)/lounge" />;
  if (waiting || !on) return <View style={styles.container} />;
  const replyId = routeParam(params.replyId);
  return <ConfessionReplies key={`${submissionSk}|${replyId ?? ''}`} promptId={promptId} submissionSk={submissionSk} targetReplyId={replyId} />;
}

function ConfessionReplies({ promptId, submissionSk, targetReplyId }: TalkIds & { targetReplyId: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const ids: TalkIds = { promptId, submissionSk };
  const scrollRef = useRef<ScrollViewInstance>(null);

  // Why the first page failed, in the server's words when it has some.
  const [loadError, setLoadError] = useState<string | null>(null);
  const {
    thread, setThread, replies, setReplies, nextKey, loading,
    loadingMore, loadMoreFailed, loadMore, loadUntil, loadRest, reloadLoaded,
  } = useThreadReplies<TalkThread, TalkReply>(submissionSk, undefined, async (lastKey) => {
    try {
      return await getReplies({ promptId, submissionSk }, lastKey);
    } catch (err) {
      const failure = talkFailure(err);
      if (failure.code === 'REPLIES_OFF') turnRepliesOff(failure.message);
      setLoadError(failure.code === 'NOT_AVAILABLE' ? GONE : failure.message);
      throw err;
    }
  });
  const autoLoad = useAutoLoad(!!nextKey, loadMore);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // Shown over the page, which is hidden, not removed: their text is kept.
  const [support, setSupport] = useState<{ message: string; support: ConfessionSupport } | null>(null);
  const closeSupport = useCallback(() => setSupport(null), []);
  const openSupport = (message: string, s: ConfessionSupport) => {
    Keyboard.dismiss();
    setSupport({ message, support: s });
  };

  // Opened from a notification: find that reply, then scroll to it.
  const [searched, setSearched] = useState(!targetReplyId);
  const searchStarted = useRef(false);
  useEffect(() => {
    if (!targetReplyId || searchStarted.current || loading || !thread) return;
    searchStarted.current = true;
    loadUntil(targetReplyId, FIND_MAX_PAGES).then((outcome) => {
      setSearched(true);
      if (outcome === 'missing') showToast(COMMENT_DELETED_MESSAGE);
    });
  }, [loading, thread, targetReplyId, loadUntil, showToast]);
  const anchor = useReplyAnchor(scrollRef, targetReplyId, !loading && !!thread && searched, replies.map((r) => r.replyId));

  // Asked once, with their first reply here. Nothing is chosen for them: it
  // can show their name, and it can't be changed.
  const [replyAs, setReplyAs] = useState<ReplyAs | null>(null);
  const [text, setText] = useState(() => draftFor(submissionSk) ?? '');
  // Replies turned off while they were writing: this screen closes, their text
  // is kept.
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => () => {
    if (repliesState().on === false && textRef.current.trim()) keepDraft(submissionSk, textRef.current);
  }, [submissionSk]);
  const [replyingTo, setReplyingTo] = useState<TalkReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const setTalk = (edit: (t: Talk) => Talk) => setThread((t) => t && { ...t, talk: edit(t.talk) });
  const setMe = (edit: (m: TalkMe) => TalkMe) => setThread((t) => t && { ...t, me: edit(t.me) });

  // What a refusal means for this page. Returns the message to show.
  const refused = (f: TalkFailure): string => {
    // Turned off in AWS: back to the confessions, which show the message.
    if (f.code === 'REPLIES_OFF') turnRepliesOff(f.message);
    if (f.code === 'CHOOSE_IDENTITY') setMe((m) => ({ ...m, identity: null }));
    // Changed since it loaded: read it again.
    if (f.code === 'REPLIES_CLOSED' || f.code === 'READ_ONLY') {
      setMe((m) => ({ ...m, canReply: false }));
      setTalk((t) => ({ ...t, replyState: f.code === 'READ_ONLY' ? 'ended' : 'closed' }));
      reloadLoaded();
    }
    return f.message === TRY_AGAIN && f.code === 'CHOOSE_IDENTITY' ? 'Choose how you want to appear first.' : f.message;
  };

  const me = thread?.me;
  const canSend = !!text.trim() && !busy && !!(me?.identity || replyAs);
  const send = async () => {
    if (!canSend || !me) return;
    setBusy(true);
    setError(null);
    const result = await sendReply(ids, text.trim(), me.identity ? null : replyAs, replyingTo?.replyId ?? null);
    if (!result.ok) {
      setBusy(false);
      if (result.support) { openSupport(result.message, result.support); return; }
      const message = refused(result);
      setError(message);
      // The box goes away with the replies, so say it where it can be seen.
      if (result.code === 'REPLIES_CLOSED' || result.code === 'READ_ONLY') showToast(message);
      return;
    }
    setText('');
    keepDraft(submissionSk, null);
    setReplyingTo(null);
    Keyboard.dismiss();
    // Replies read oldest first: the rest come before the new one.
    await loadRest();
    const sent = result.reply;
    if (sent) setReplies((prev) => (prev.some((r) => r.replyId === sent.replyId) ? prev : [...prev, sent]));
    if (result.me) setMe(() => result.me!);
    setTalk((t) => ({ ...t, replyCount: result.replyCount ?? t.replyCount + 1 }));
    if (!sent || !result.me) await reloadLoaded();
    setBusy(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const toggleOpen = async () => {
    if (!thread || busy) return;
    const open = thread.talk.replyState !== 'open';
    setBusy(true);
    const result = await setRepliesOpen(ids, open);
    setBusy(false);
    if (!result.ok) { showToast(refused(result)); return; }
    setTalk((t) => ({ ...t, replyState: open ? 'open' : 'closed' }));
    setMe((m) => result.me ?? { ...m, canReply: open });
  };

  const reactReply = async (r: TalkReply, emoji: string) => {
    const toggle = () => setReplies((prev) => prev.map((x) => (
      x.replyId === r.replyId ? { ...x, reactions: toggleTalkReaction(x.reactions, emoji) } : x
    )));
    toggle();
    const result = await reactToReply(ids, r.replyId, emoji);
    if (!result.ok) { toggle(); showToast(refused(result)); }
  };
  const saveReply = async (r: TalkReply, content: string): Promise<string | null> => {
    const result = await editReply(ids, r.replyId, content);
    if (!result.ok) {
      // Their edit stays open behind the support view.
      if (result.support) { openSupport(result.message, result.support); return ''; }
      if (result.code === 'REPLIES_OFF') keepDraft(r.replyId, content);
      return refused(result);
    }
    keepDraft(r.replyId, null);
    const edited = result.reply ?? { ...r, body: content, editedAt: new Date().toISOString() };
    setReplies((prev) => prev.map((x) => (x.replyId === r.replyId ? edited : x)));
    return null;
  };
  const removeReply = (r: TalkReply) => confirmDeletePost(async () => {
    const result = await deleteReply(ids, r.replyId);
    if (!result.ok) { showToast(refused(result)); return; }
    setReplies((prev) => withoutReplies(prev, (x) => x.replyId === r.replyId, 'deleted'));
    setReplyingTo((to) => (to?.replyId === r.replyId ? null : to));
    setTalk((t) => ({ ...t, replyCount: result.replyCount ?? Math.max(0, t.replyCount - 1) }));
    showToast(POST_DELETED_TOAST);
  });
  const hide = (gone: (r: TalkReply) => boolean) => {
    setReplies((prev) => withoutReplies(prev, gone, 'hidden'));
    setReplyingTo((to) => (to && gone(to) ? null : to));
  };

  const cardActions: TalkCardActions = {
    onToast: showToast,
    onSupport: openSupport,
    onReact: (_talk, emoji) => {
      const toggle = () => setTalk((t) => ({ ...t, reactions: toggleTalkReaction(t.reactions, emoji) }));
      toggle();
      reactToTalk(submissionSk, emoji).catch((err) => {
        toggle();
        const off = repliesOffMessage(err);
        if (off) turnRepliesOff(off);
      });
    },
    onEdited: (_talk, content, editedAt) => setTalk((t) => ({ ...t, content, editedAt })),
    onDeleted: () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/lounge' as any); },
  };

  const whoOption = (value: ReplyAs, title: string, detail: string) => (
    <TouchableOpacity
      style={[styles.whoOption, replyAs === value && styles.whoOptionOn]}
      onPress={() => setReplyAs(value)}
      accessibilityRole="radio"
      accessibilityState={{ checked: replyAs === value }}
      accessibilityLabel={`${title}. ${detail}`}
    >
      <Text style={[styles.whoTitle, replyAs === value && styles.onGold]}>{title}</Text>
      <Text style={[styles.whoDetail, replyAs === value && styles.onGold]}>{detail}</Text>
    </TouchableOpacity>
  );

  const talk = thread?.talk;
  const past = !!talk && isPast(talk);
  const canReply = !!me?.canReply && !past;
  const closedByMe = !!me?.canCloseReplies && talk?.replyState === 'closed';
  const closedNote = !talk ? '' : past ? 'This is a past confession, so it can only be read.'
    : talk.replyState === 'off' ? 'Just venting. Reactions only.'
    : talk.replyState === 'closed' ? 'The Original Poster closed replies.'
    : "You can't reply here right now.";

  return (
    <>
    {support && <ConfessionSupportView message={support.message} support={support.support} onDone={closeSupport} />}
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }, support && styles.hidden]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {toast && (
        <View style={[styles.toast, { top: insets.top + spacing.sm }]} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} maxFontSizeMultiplier={1.3}>{past ? 'Past Confession' : 'Confession'}</Text>
      </LoungeTopBar>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        {...autoLoad}
      >
        {loading || !talk ? (
          loading ? <ActivityIndicator color={GOLD} style={{ marginTop: spacing.xl }} /> : <Text style={styles.note}>{loadError ?? TRY_AGAIN}</Text>
        ) : (
          <>
            <TalkCard talk={talk} canReport actions={cardActions} />

            {me?.canCloseReplies && !past && (
              <View style={styles.openRow}>
                <Text style={styles.openText}>{talk.replyState === 'open' ? 'Replies are open.' : 'You closed replies.'}</Text>
                <TouchableOpacity style={styles.openButton} onPress={toggleOpen} disabled={busy} accessibilityRole="button">
                  <Text style={styles.openButtonText}>{talk.replyState === 'open' ? 'Close replies' : 'Reopen replies'}</Text>
                </TouchableOpacity>
              </View>
            )}

            {replies.map((r) => (
              <ReplyAnchor key={r.replyId} replyId={r.replyId} anchor={anchor}>
                <TalkReplyRow
                  reply={r}
                  threadId={talk.threadId}
                  onReplyTo={canReply ? () => { setReplyingTo(r); inputRef.current?.focus(); } : undefined}
                  onReact={past ? undefined : (emoji) => reactReply(r, emoji)}
                  onSave={past ? undefined : (content) => saveReply(r, content)}
                  onDelete={past ? undefined : () => removeReply(r)}
                  onHide={past ? undefined : async () => {
                    const result = await hideReply(ids, r.replyId);
                    return result.ok ? { hidden: true, message: POST_HIDDEN_TOAST } : { hidden: false, message: refused(result) };
                  }}
                  onHidden={() => hide((x) => x.replyId === r.replyId)}
                  onBlocked={(userId) => hide((x) => x.author.userId === userId)}
                  onToast={showToast}
                />
              </ReplyAnchor>
            ))}
            {canReply && replies.length === 0 && !nextKey && (
              <Text style={styles.note}>{me?.isOriginalPoster ? 'No replies yet.' : 'No replies yet. Yours could be the first.'}</Text>
            )}
            <LoadMoreReplies hasMore={!!nextKey} loading={loadingMore} failed={loadMoreFailed} onPress={loadMore} tone="dark" />
          </>
        )}
      </ScrollView>

      {/* Outside the ScrollView, so it stays above the keyboard. */}
      {talk && me && (!canReply ? (
        // The Original Poster already has this beside Reopen.
        !closedByMe && (
          <View style={styles.footer}><Text style={[styles.note, styles.center]}>{closedNote}</Text></View>
        )
      ) : (
        <View style={styles.footer}>
          {replyingTo && (
            <View style={styles.toRow}>
              <ReplyArrow size={14} lineHeight={20} />
              <Text style={styles.toText} numberOfLines={1}>Replying to {replyingTo.author.label}</Text>
              <TouchableOpacity style={styles.toCancel} onPress={() => setReplyingTo(null)} accessibilityRole="button" accessibilityLabel="Stop replying to them">
                <Text style={styles.toText}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          {me.identity ? (
            <View style={styles.asRow}>
              <WhoAvatar who={me.identity} size={24} />
              <Text style={styles.asText}>Replying as {me.identity.label}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.asText}>How should you appear? You can't change it for this confession.</Text>
              <View style={styles.whoRow} accessibilityRole="radiogroup">
                {whoOption('character', 'As a character', 'Picked at random')}
                {whoOption('name', 'As myself', 'Your name and photo')}
              </View>
            </>
          )}
          {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              maxLength={MAX_REPLY}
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
          {text.length >= MAX_REPLY - 100 && <Text style={styles.count}>{text.length} of {MAX_REPLY}</Text>}
        </View>
      ))}
    </KeyboardAvoidingView>
    </>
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
  footer: { paddingHorizontal: spacing.md, paddingVertical: 12, gap: spacing.sm, backgroundColor: PAGE_BG, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  asRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  asText: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: IVORY, fontFamily: 'Nunito_600SemiBold' },
  whoRow: { flexDirection: 'row', gap: spacing.sm },
  whoOption: { flex: 1, minHeight: 52, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingHorizontal: 12, paddingVertical: 6 },
  whoOptionOn: { backgroundColor: GOLD, borderColor: GOLD },
  whoTitle: { fontSize: 15, lineHeight: 20, color: IVORY, fontFamily: 'Nunito_700Bold' },
  whoDetail: { fontSize: 13, lineHeight: 18, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  onGold: { color: PAGE_BG },
  toRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  toText: { flex: 1, fontSize: 14, lineHeight: 20, color: GOLD, fontFamily: 'Nunito_600SemiBold' },
  toCancel: { minHeight: 36, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  count: { fontSize: 13, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  hidden: { display: 'none' },
  toast: { position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 60, elevation: 8, backgroundColor: 'rgba(253,250,246,0.97)', borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  toastText: { fontSize: 14, color: PAGE_BG, fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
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
