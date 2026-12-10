import { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, TextInput, Keyboard,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { CaretLeft } from '../../../../components/icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { apiGet, apiPost, hasSession } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { spacing, radius, colors } from '../../../../lib/theme';
import PostMenu from '../../../../components/lounge/PostMenu';
import { OptimizedImage } from '../../../../components/OptimizedImage';
import {
  SpoilerCover, SpoilerTag, useSpoilerReveal, isThreadClosedError, THREAD_CLOSED_MESSAGE,
} from '../../../../components/lounge/Spoiler';
import { IRIS_AVATAR } from '../../../../lib/irisAvatar';
import { ReplyAnchor, useReplyAnchor } from '../../../../components/lounge/ReplyAnchor';
import { useThreadReplies, useAutoLoad } from '../../../../components/lounge/useThreadReplies';
import { LoadMoreReplies } from '../../../../components/lounge/LoadMoreReplies';
import {
  apiErrorMessage, apiErrorStatus, confirmDeletePost, deletePost, COMMENT_DELETED_MESSAGE,
} from '../../../../components/lounge/deletePost';

const normalizeReply = (r: Reply): Reply => ({ ...r, reactions: r.reactions ?? [] });
// A reply-notification target on a later page: read at most this many pages.
const DEEP_LINK_MAX_PAGES = 10;
import IrisAttachment, { type IrisAttachmentData } from '../../../../components/lounge/IrisAttachment';

const EMOJI_TRAY = ['❤️', '😂', '😭', '🔥', '👏', '✨', '😍', '💀', '🫶', '📚'];

type Reaction = { emoji: string; count: number; reactedByMe: boolean };
// Anonymous replies come back with userId, displayName and avatarUrl null
// (no posting option here, but the replies endpoint is shared with discussions).
type Reply = {
  replyId: string; threadId: string; userId: string | null;
  displayName: string | null; avatarUrl: string | null; body: string | null;
  anonymous?: boolean;
  mediaUrl: string | null; reactions: Reaction[]; createdAt: string; isOwn: boolean;
  spoiler?: boolean;
  // Edit and delete need sk; canEdit / canDelete are decided by the server
  // (own post, within 30 minutes).
  sk?: string; canEdit?: boolean; canDelete?: boolean; editedAt?: string | null;
};
type Thread = {
  threadId: string; topicLabel: string | null; body: string | null;
  authorId: string; authorName: string; authorAvatar: string | null;
  replyCount: number; createdAt: string;
  // Set once the discussion is closed.
  closed?: boolean;
  // loungeGetThreadReplies v10: optional image or book grid.
  attachment?: IrisAttachmentData;
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function getInitials(name: string): string {
  if (!name || typeof name !== 'string') return '?';
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

const isAnonymous = (r: Pick<Reply, 'anonymous' | 'userId'>) => !!r.anonymous || r.userId === null;

function Avatar({ url, name, size = 30, isIris = false, anonymous = false }: { url: string | null; name: string; size?: number; isIris?: boolean; anonymous?: boolean }) {
  // Iris's picture opens a chat with her.
  const router = useRouter();
  if (isIris) return (
    <TouchableOpacity onPress={() => router.push('/iris/chat?from=lounge/iris-thoughts' as any)} accessibilityRole="button" accessibilityLabel="Chat with Iris">
      <Image source={{ uri: IRIS_AVATAR }} style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', borderWidth: 2, borderColor: '#E8D5E5' }} />
    </TouchableOpacity>
  );
  // Anonymous: a plain circle, no photo or initials.
  if (anonymous) return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#6A5969' }} accessibilityLabel="Anonymous" />;
  // User's own avatar — a real upload (profile-photos/), unlike the static Iris asset above.
  if (url) return <OptimizedImage uri={url} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#6A5969', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: size * 0.35, fontWeight: '600' }}>{getInitials(name)}</Text>
    </View>
  );
}

function ReactionBar({ replyId, reactions, onReact }: { replyId: string; reactions: Reaction[]; onReact: (replyId: string, emoji: string) => void }) {
  if (reactions.length === 0) return null;
  return (
    <View style={styles.reactionBar}>
      {reactions.map((r) => (
        <TouchableOpacity
          key={r.emoji}
          style={[styles.reactionButton, r.reactedByMe && styles.reactionButtonActive]}
          onPress={() => onReact(replyId, r.emoji)}
        >
          <Text style={styles.reactionEmoji}>{r.emoji}</Text>
          <Text style={[styles.reactionCount, r.reactedByMe && styles.reactionCountActive]}>{r.count}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function MessageBubble({ reply, onReact, threadId, onBlock, onHidden, onEdit, onDelete, onToast, revealed, onReveal }: {
  reply: Reply; onReact: (replyId: string, emoji: string) => void;
  threadId: string; onBlock: (userId: string) => void; onHidden: (replyId: string) => void;
  onEdit: (reply: Reply) => void; onDelete: (reply: Reply) => void; onToast: (msg: string) => void;
  revealed: boolean; onReveal: (replyId: string) => void;
}) {
  const isIris = reply.userId === 'IRIS';
  const anonymous = isAnonymous(reply);
  const name = anonymous ? 'Anonymous' : (reply.displayName ?? 'Anonymous');
  // Others' spoilers stay covered (text + image) until tapped; own ones never are.
  const covered = !!reply.spoiler && !reply.isOwn && !revealed;

  if (isIris) {
    return (
      <View style={styles.irisBubbleRow}>
        <View style={styles.irisBubbleContent}>
          <View style={styles.irisBubble}>
            {!!reply.spoiler && !covered && <SpoilerTag />}
            {covered ? (
              <SpoilerCover onReveal={() => onReveal(reply.replyId)} />
            ) : (
              <>
                {reply.body && <Text style={styles.irisBubbleText}>{reply.body}</Text>}
                {reply.mediaUrl && <OptimizedImage uri={reply.mediaUrl} style={styles.bubbleMedia} contentFit="cover" />}
              </>
            )}
          </View>
          <Text style={styles.irisBubbleTime}>Iris · {timeAgo(reply.createdAt)}</Text>
          <ReactionBar replyId={reply.replyId} reactions={reply.reactions} onReact={onReact} />
        </View>
        <Avatar url={null} name="Iris" size={30} isIris />
      </View>
    );
  }

  return (
    <View style={styles.userBubbleRow}>
      <Avatar url={reply.avatarUrl} name={name} size={30} anonymous={anonymous} />
      <View style={styles.userBubbleContent}>
        <View style={[styles.userBubble, reply.isOwn && styles.userBubbleOwn]}>
          <Text style={styles.userBubbleName}>{reply.isOwn && !anonymous ? 'you' : name}</Text>
          {!!reply.spoiler && !covered && <SpoilerTag tone="dark" />}
          {covered ? (
            <SpoilerCover tone="dark" onReveal={() => onReveal(reply.replyId)} />
          ) : (
            <>
              {reply.body && <Text style={styles.userBubbleText}>{reply.body}</Text>}
              {reply.mediaUrl && <OptimizedImage uri={reply.mediaUrl} style={styles.bubbleMedia} contentFit="cover" />}
            </>
          )}
        </View>
        <View style={styles.userBubbleFooter}>
          <Text style={styles.userBubbleTime}>
            {timeAgo(reply.createdAt)}{reply.editedAt ? ' · edited' : ''}
          </Text>
          {/* Own posts: Edit / Delete while the server allows them (sk needed). */}
          {!!reply.sk && (reply.canEdit === true || reply.canDelete === true) && (
            <View style={styles.ownActions}>
              {reply.canEdit === true && (
                <TouchableOpacity onPress={() => onEdit(reply)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.deleteText}>Edit</Text>
                </TouchableOpacity>
              )}
              {reply.canDelete === true && (
                <TouchableOpacity onPress={() => onDelete(reply)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.deleteText}>Delete</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {!reply.isOwn && (
            <PostMenu
              threadId={threadId}
              replyId={reply.replyId}
              targetUserId={reply.userId}
              displayName={name}
              isOwn={false}
              sk={reply.sk}
              onHidden={onHidden}
              onBlocked={onBlock}
              onToast={onToast}
            />
          )}
        </View>
        <ReactionBar replyId={reply.replyId} reactions={reply.reactions} onReact={onReact} />
      </View>
    </View>
  );
}

export default function IrisThoughtsScreen() {
  const router = useRouter();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  // replyId: from a reply notification (via /lounge/reply): scroll to and highlight it.
  const { id, title: paramTitle, prompt: paramPrompt, replyId: replyIdParam } = useLocalSearchParams<{ id: string; title: string; prompt: string; replyId?: string }>();
  // Explicitly decode in case Expo Router leaves %23 etc. un-decoded — the
  // Lambda pk checks are literal startsWith("THREAD#") / ("IRIS#CHAT#") and
  // will reject any encoded variant.
  const rawId = Array.isArray(id) ? id[0] : id;
  const threadId = rawId ? decodeURIComponent(rawId) : null;
  const scrollRef = useRef<ScrollViewInstance>(null);

  // Replies a page at a time (50, oldest first); see useThreadReplies.
  const {
    thread, setThread, replies, setReplies, nextKey, loading, error: repliesError,
    loadingMore, loadMoreFailed, loadMore, loadUntil, loadRest, reloadLoaded,
  } = useThreadReplies<Thread, Reply>(threadId, normalizeReply);
  const autoLoad = useAutoLoad(!!nextKey, loadMore);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Set by a 403 "This discussion is closed." on post, or by thread.closed.
  const [closedNow, setClosedNow] = useState(false);
  const { isRevealed, reveal } = useSpoilerReveal();

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardWillShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardWillHide', () => setKeyboardVisible(false));
    // Android uses keyboardDidShow/Hide instead
    const showSubAndroid = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSubAndroid = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
      showSubAndroid.remove();
      hideSubAndroid.remove();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const handleBlock = useCallback((userId: string) => {
    // Never block on a missing userId: it would hide every anonymous reply.
    if (!userId) return;
    setBlockedUsers((prev) => [...prev, userId]);
    setReplies((prev) => prev.filter((r) => r.userId !== userId));
  }, []);

  // Hidden by this member: it leaves their list. The count stays.
  const handleHidden = useCallback((replyId: string) => {
    setReplies((prev) => prev.filter((r) => r.replyId !== replyId));
  }, []);

  const handleDelete = useCallback((reply: Reply) => {
    if (!threadId || !reply.sk) return;
    const sk = reply.sk;
    confirmDeletePost(async () => {
      const result = await deletePost(threadId, reply.replyId, sk);
      if (result.removed) {
        setReplies((prev) => prev.filter((r) => r.replyId !== reply.replyId));
        if (result.deletedNow) setThread((t) => (t ? { ...t, replyCount: Math.max(0, t.replyCount - 1) } : t));
      }
      showToast(result.message);
    });
  }, [threadId, showToast]);

  // Reload after the server says a post is gone: as many pages as were
  // loaded, so the member keeps their place.
  const reloadThread = useCallback(() => { reloadLoaded(); }, [reloadLoaded]);

  // Edit: same endpoint and behaviour as the thread screen. No spoiler field
  // is sent, so the post keeps whatever spoiler flag it has.
  const [editingReply, setEditingReply] = useState<Reply | null>(null);
  const [editText, setEditText] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const closeEditor = useCallback(() => {
    setEditingReply(null);
    setEditText('');
    setEditError(null);
  }, []);

  const handleEdit = useCallback((reply: Reply) => {
    if (requireAccount('reply', { source: 'lounge_reply' })) return;
    setEditingReply(reply);
    setEditText(reply.body ?? '');
    setEditError(null);
  }, [requireAccount]);

  const submitEdit = async () => {
    if (!editingReply || !editingReply.sk || !editText.trim() || editSubmitting || !threadId) return;
    if (requireAccount('reply', { source: 'lounge_reply' })) return;
    const target = editingReply;
    setEditError(null);
    setEditSubmitting(true);
    try {
      const res = await apiPost<{ result: string; message?: string; reply?: { replyId: string; body: string; editedAt: string; canEdit: boolean } }>(
        '/lounge/thread/edit',
        { threadId, replyId: target.replyId, sk: target.sk, content: editText.trim() }
      );
      if (res.result === 'updated' && res.reply) {
        setReplies((prev) => prev.map((r) => r.replyId === target.replyId
          ? { ...r, body: res.reply!.body, editedAt: res.reply!.editedAt, canEdit: res.reply!.canEdit }
          : r));
        closeEditor();
      } else if (res.result === 'rejected_minor') {
        setEditError(res.message ?? "That edit didn't quite fit the vibe — give it another go! 💛");
      } else {
        setEditError("Couldn't save your edit. Please try again.");
      }
    } catch (err) {
      if (isThreadClosedError(err)) { setClosedNow(true); closeEditor(); }
      else if (apiErrorStatus(err) === 409) {
        // "This post was deleted.": close the editor and refresh.
        closeEditor();
        showToast(apiErrorMessage(err, 'This post was deleted.'));
        reloadThread();
      }
      else setEditError(apiErrorMessage(err, "Couldn't save your edit. Please try again."));
    } finally {
      setEditSubmitting(false);
    }
  };

  useEffect(() => {
    if (!threadId) return;
    // Guests have no block list.
    hasSession().then((signedIn) => {
      if (!signedIn) return;
      apiGet<{ blockedUsers: string[] }>('/lounge/blocked-users')
        .then((res) => setBlockedUsers(res.blockedUsers ?? []))
        .catch(() => {});
    });
  }, [threadId]);

  const targetReplyId = (Array.isArray(replyIdParam) ? replyIdParam[0] : replyIdParam) ?? null;

  // Opened from a reply notification: load later pages until the reply is
  // found (at most DEEP_LINK_MAX_PAGES). If every page is loaded and it isn't
  // there, it was deleted: the thread opens at the top with a note. Blocked
  // members' replies count as present. Runs once.
  const [targetSearched, setTargetSearched] = useState(false);
  const targetSearchStarted = useRef(false);
  useEffect(() => {
    if (targetSearchStarted.current || loading) return;
    targetSearchStarted.current = true;
    if (!targetReplyId || repliesError) { setTargetSearched(true); return; }
    loadUntil(targetReplyId, DEEP_LINK_MAX_PAGES).then((outcome) => {
      setTargetSearched(true);
      if (outcome === 'missing') showToast(COMMENT_DELETED_MESSAGE);
    });
  }, [loading, repliesError, targetReplyId, loadUntil, showToast]);

  const replyAnchor = useReplyAnchor(
    scrollRef,
    targetReplyId,
    !loading && targetSearched,
    replies.filter((r) => !(r.userId !== null && blockedUsers.includes(r.userId))).map((r) => r.replyId),
  );

  const handleReact = useCallback(async (replyId: string, emoji: string) => {
    if (!threadId) return;
    if (requireAccount('react', { source: 'lounge_react' })) return;
    setReplies((prev) => prev.map((r) => {
      if (r.replyId !== replyId) return r;
      const existing = r.reactions.find((rx) => rx.emoji === emoji);
      if (existing) {
        return { ...r, reactions: r.reactions.map((rx) => rx.emoji === emoji ? { ...rx, count: rx.reactedByMe ? rx.count - 1 : rx.count + 1, reactedByMe: !rx.reactedByMe } : rx).filter((rx) => rx.count > 0) };
      }
      return { ...r, reactions: [...r.reactions, { emoji, count: 1, reactedByMe: true }] };
    }));
    try { await apiPost('/lounge/thread/react', { threadId, replyId, emoji }); } catch {}
  }, [threadId, requireAccount]);

  const submitReply = async () => {
    if (submitting || !text.trim() || !threadId) return;
    if (requireAccount('reply', { source: 'lounge_reply' })) return;
    setSubmitting(true);
    setSubmitError(null);
    setShowEmojiTray(false);
    try {
      const res = await apiPost<{ result: string; reply?: Reply }>(
        '/lounge/thread/reply',
        // No spoiler marking here: that's for the Community Read only.
        { threadId, content: text.trim() }
      );
      if (res.result === 'published' && res.reply) {
        const posted: Reply = { ...res.reply, reactions: res.reply.reactions ?? [] };
        setText('');
        // Newer replies not loaded yet: load them first, so the new reply lands
        // at the true end. Those pages also bring a fresh reply count;
        // otherwise count it here.
        const pagesRead = await loadRest();
        setReplies((prev) => prev.some((r) => r.replyId === posted.replyId) ? prev : [...prev, posted]);
        if (pagesRead === 0) setThread((t) => (t ? { ...t, replyCount: t.replyCount + 1 } : t));
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
        // loungePostThreadReply v6+ returns sk / canEdit / canDelete. Older
        // versions don't: reload the loaded pages to get them (Edit / Delete).
        if (!res.reply.sk) setTimeout(() => { reloadLoaded(); }, 1200);
      } else if (res.result === 'rejected_minor') {
        setSubmitError("That didn't quite fit the vibe — give it another go! 💛");
      } else {
        setSubmitError("Something went wrong. Please try again.");
      }
    } catch (err) {
      if (isThreadClosedError(err)) setClosedNow(true);
      else setSubmitError("Couldn't post your reply. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // No full-screen spinner: the header and post render right away from the
  // card's title/prompt (route params); only the replies area waits.
  const visibleReplies = replies.filter((r) => !(r.userId !== null && blockedUsers.includes(r.userId)));
  const isClosed = closedNow || thread?.closed === true;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <CaretLeft size={20} color="#C4A882" weight="bold" />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <TouchableOpacity onPress={() => router.push('/iris/chat?from=lounge/iris-thoughts' as any)} accessibilityRole="button" accessibilityLabel="Chat with Iris">
              <Image source={{ uri: IRIS_AVATAR }} style={styles.headerAvatar} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerLabel}>Iris Has Thoughts</Text>
              <Text style={styles.headerTitle}>{thread?.topicLabel ?? paramTitle ?? "This week's mood"}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* MESSAGES */}
      <ScrollView
        ref={scrollRef}
        style={styles.messages}
        contentContainerStyle={styles.messagesContent}
        showsVerticalScrollIndicator={false}
        // Next page as the member nears the bottom (also after a short page).
        {...autoLoad}
      >
          {(thread?.body ?? paramPrompt) ? (
            <View style={styles.threadBody}>
              <Text style={styles.threadBodyText} maxFontSizeMultiplier={1.3}>{thread?.body ?? paramPrompt}</Text>
            </View>
          ) : null}
          {thread?.attachment ? <IrisAttachment attachment={thread.attachment} /> : null}
          {loading ? (
            <View style={styles.repliesLoading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>Getting Iris's thoughts…</Text>
            </View>
          ) : replies.length === 0 ? (
            <View style={styles.emptyReplies}>
              <Text style={styles.emptyRepliesTitle}>Be the first to share your thoughts…</Text>
            </View>
          ) : (
            visibleReplies.map((reply) => (
              <ReplyAnchor key={reply.replyId} replyId={reply.replyId} anchor={replyAnchor}>
                {editingReply?.replyId === reply.replyId ? (
                  <View style={styles.editContainer}>
                    <TextInput
                      value={editText}
                      onChangeText={setEditText}
                      multiline
                      autoFocus
                      style={styles.editInput}
                      placeholderTextColor="#C4B5A5"
                    />
                    <View style={styles.editActions}>
                      <TouchableOpacity onPress={closeEditor} style={styles.editCancelButton} disabled={editSubmitting}>
                        <Text style={styles.editCancelText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={submitEdit}
                        style={[styles.editSaveButton, (editSubmitting || !editText.trim()) && styles.editSaveButtonDisabled]}
                        disabled={editSubmitting || !editText.trim()}
                      >
                        <Text style={styles.editSaveText}>{editSubmitting ? 'Saving…' : 'Save'}</Text>
                      </TouchableOpacity>
                    </View>
                    {editError ? <Text style={styles.editErrorText}>{editError}</Text> : null}
                  </View>
                ) : (
                  <MessageBubble reply={reply} onReact={handleReact} threadId={threadId!} onBlock={handleBlock} onHidden={handleHidden}
                    onEdit={handleEdit} onDelete={handleDelete} onToast={showToast}
                    revealed={isRevealed(reply.replyId)} onReveal={reveal} />
                )}
              </ReplyAnchor>
            ))
          )}
          <LoadMoreReplies hasMore={!!nextKey} loading={loadingMore} failed={loadMoreFailed} onPress={() => { loadMore(); }} tone="dark" />
          <View style={{ height: spacing.xl }} />
      </ScrollView>

      {/* CLOSED — replaces the composer once the discussion has closed */}
      {threadId && !loading && isClosed && (
        <View style={[styles.closedBar, { paddingBottom: spacing.sm }]}>
          <Text style={styles.closedText}>🔒 {THREAD_CLOSED_MESSAGE}</Text>
        </View>
      )}

      {/* COMPOSER — show if threadId is available, even on replies error.
          Hidden while loading: we don't yet know whether the thread is closed. */}
      {threadId && !loading && !isClosed && (
        <View style={[styles.composer, { paddingBottom: spacing.sm }]}>
          {showEmojiTray && (
            <View style={styles.emojiTray}>
              {EMOJI_TRAY.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={styles.emojiButton}
                  onPress={() => { setText((prev) => prev + emoji); setShowEmojiTray(false); }}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {submitError && <Text style={styles.submitError}>{submitError}</Text>}

          <View style={styles.composerRow}>
            <TouchableOpacity
              style={[styles.composerButton, showEmojiTray && styles.composerButtonActive]}
              onPress={() => setShowEmojiTray(!showEmojiTray)}
            >
              <Text style={styles.composerButtonEmoji}>😊</Text>
            </TouchableOpacity>

            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Share your thoughts…"
              placeholderTextColor="#C4B5A5"
              multiline
              style={styles.composerInput}
            />

            <TouchableOpacity
              style={[styles.sendButton, (!text.trim() || submitting) && styles.sendButtonDisabled]}
              onPress={submitReply}
              disabled={!text.trim() || submitting}
            >
              <Text style={styles.sendButtonText}>→</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0EDE4' },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, flexShrink: 0 },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  backArrow: { fontSize: 20, color: '#6A5550' },
  headerInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#E8D5E5' },
  headerLabel: { fontSize: 9, letterSpacing: 1.8, textTransform: 'uppercase', color: '#9B6B9B', fontFamily: 'Nunito_700Bold' },
  headerTitle: { fontSize: 16, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic' },
  headerReplies: { fontSize: 11, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  threadBody: { backgroundColor: '#FDFAF6', borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: '#E8D5E5', marginBottom: spacing.md },
  threadBodyText: { fontSize: 15, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 22 },
  threadBodyAuthor: { fontSize: 10, color: '#9B6B9B', fontFamily: 'Nunito_700Bold', marginTop: spacing.xs },
  messages: { flex: 1 },
  messagesContent: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 120 },
  irisBubbleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end', gap: spacing.sm, marginBottom: spacing.md },
  irisBubbleContent: { maxWidth: '78%', alignItems: 'flex-end' },
  irisBubble: { backgroundColor: '#FDFAF6', borderRadius: 18, borderBottomRightRadius: 4, padding: spacing.md, borderWidth: 1, borderColor: '#E8D5E5' },
  irisBubbleText: { fontSize: 14, color: '#1A1A2E', lineHeight: 21, fontFamily: 'Nunito_400Regular' },
  irisBubbleTime: { fontSize: 10, color: '#C4A882', marginTop: spacing.xs, fontFamily: 'Nunito_400Regular' },
  userBubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.md },
  userBubbleContent: { maxWidth: '78%' },
  userBubble: { backgroundColor: '#6A5969', borderRadius: 18, borderBottomLeftRadius: 4, padding: spacing.md },
  userBubbleOwn: { backgroundColor: '#B83255' },
  userBubbleName: { fontSize: 10, fontFamily: 'Nunito_700Bold', color: 'rgba(255,255,255,0.8)', marginBottom: 4 },
  userBubbleText: { fontSize: 14, color: '#fff', lineHeight: 21, fontFamily: 'Nunito_400Regular' },
  userBubbleFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  userBubbleTime: { fontSize: 10, color: '#C4A882', fontFamily: 'Nunito_400Regular' },
  deleteText: { fontSize: 11, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  ownActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Inline editor for an own post (dark screen).
  editContainer: { marginBottom: spacing.md, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 16, padding: spacing.sm, borderWidth: 1, borderColor: 'rgba(196,168,130,0.3)' },
  editInput: { backgroundColor: '#FDFAF6', borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, color: '#3A2C28', minHeight: 60, maxHeight: 160, textAlignVertical: 'top' },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm },
  editCancelButton: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  editCancelText: { fontSize: 13, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  editSaveButton: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: '#B83255' },
  editSaveButtonDisabled: { backgroundColor: '#6A5969' },
  editSaveText: { fontSize: 13, color: '#fff', fontFamily: 'Nunito_700Bold' },
  editErrorText: { fontSize: 12, color: '#F5A3BC', marginTop: spacing.xs },
  bubbleMedia: { width: '100%', height: 180, borderRadius: 12, marginTop: spacing.sm },
  reactionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  reactionButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#F5F0EB', borderWidth: 1, borderColor: 'transparent' },
  reactionButtonActive: { backgroundColor: 'rgba(184,50,85,0.1)', borderColor: 'rgba(184,50,85,0.35)' },
  reactionEmoji: { fontSize: 11 },
  reactionCount: { fontSize: 11, fontWeight: '600', color: '#6A5550' },
  reactionCountActive: { color: '#B83255' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  emptyAvatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: '#E8D5E5' },
  emptyTitle: { fontSize: 22, color: '#C4A882', fontStyle: 'italic', textAlign: 'center' },
  emptySubtitle: { fontSize: 13, color: '#B09A7E', textAlign: 'center' },
  emptyReplies: { paddingVertical: 64, alignItems: 'center', gap: spacing.sm },
  emptyRepliesTitle: { fontSize: 20, color: '#C4A882', fontStyle: 'italic', textAlign: 'center' },
  emptyRepliesSubtitle: { fontSize: 13, color: '#B09A7E' },
  errorText: { fontSize: 14, color: '#6A5550', textAlign: 'center' },
  backLinkText: { fontSize: 14, color: '#B83255', textDecorationLine: 'underline' },
  loadingText: { fontSize: 14, color: '#B09A7E', marginTop: spacing.sm },
  repliesLoading: { alignItems: 'center', paddingVertical: spacing.xl },
  composer: { borderTopWidth: 1, borderTopColor: 'rgba(196,168,130,0.3)', backgroundColor: '#F0EDE4', paddingTop: spacing.sm },
  emojiTray: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  emojiButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F5F0EB', alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 18 },
  closedBar: { borderTopWidth: 1, borderTopColor: 'rgba(196,168,130,0.3)', backgroundColor: '#F0EDE4', paddingTop: spacing.md, alignItems: 'center' },
  closedText: { fontSize: 13, color: '#B09A7E', fontFamily: 'Nunito_600SemiBold' },
  submitError: { fontSize: 12, color: '#B83255', paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.sm },
  composerButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F5F0EB', alignItems: 'center', justifyContent: 'center' },
  composerButtonActive: { backgroundColor: 'rgba(184,50,85,0.1)' },
  composerButtonEmoji: { fontSize: 18 },
  composerInput: { flex: 1, backgroundColor: '#FDFAF6', borderRadius: 20, paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, color: '#3A2C28', borderWidth: 1, borderColor: '#DDD5C4', maxHeight: 100 },
  sendButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#B83255', alignItems: 'center', justifyContent: 'center' },
  sendButtonDisabled: { backgroundColor: '#DDD5C4' },
  sendButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  toast: {
    position: 'absolute', top: 60, left: 20, right: 20, zIndex: 999,
    backgroundColor: '#1A1A2E', borderRadius: 12, paddingHorizontal: spacing.md,
    paddingVertical: 10, alignItems: 'center',
  },
  toastText: { fontSize: 13, color: '#FDFAF6', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
});