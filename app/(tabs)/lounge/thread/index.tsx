import { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, Keyboard,
} from 'react-native';
import FloatingBackButton, { FloatingBackSpot, useFloatingBackAnchor } from '../../../../components/FloatingBackButton';
import type { ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { apiGet, apiPost, hasSession } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { boldParts } from '../../../../lib/plainText';
import { spacing, radius, colors } from '../../../../lib/theme';
import { EmojiTray } from '../../../../components/lounge/EmojiTray';
import PostMenu from '../../../../components/lounge/PostMenu';
import { useOpenLines } from '../../../../components/lines/LinesEntryRow';
import { FORMER_MEMBER_ID, FORMER_MEMBER_NAME } from '../../../../components/lounge/formerMember';
import { OptimizedImage } from '../../../../components/OptimizedImage';
import {
  SpoilerCover, SpoilerTag, SpoilerToggle, useSpoilerReveal, isThreadClosedError, THREAD_CLOSED_MESSAGE,
} from '../../../../components/lounge/Spoiler';
import { IRIS_AVATAR } from '../../../../lib/irisAvatar';
import { ReplyAnchor, useReplyAnchor } from '../../../../components/lounge/ReplyAnchor';
import { useThreadReplies, useAutoLoad } from '../../../../components/lounge/useThreadReplies';
import { LoadMoreReplies } from '../../../../components/lounge/LoadMoreReplies';
import {
  apiErrorMessage, apiErrorStatus, confirmDeletePost, deletePost, COMMENT_DELETED_MESSAGE,
} from '../../../../components/lounge/deletePost';


type Reaction = { emoji: string; count: number; reactedByMe: boolean };
// spoiler: the quoted reply is a spoiler — bodySnippet is never sent or shown.
// deleted: the quoted post was deleted (no name or text then).
// hidden: the quoted post is from a member you blocked, or one you hid (no
// name or text then either).
type ReplyTo = {
  replyId: string; displayName: string | null; bodySnippet: string | null;
  spoiler?: boolean; deleted?: boolean; hidden?: boolean;
};
// Anonymous replies come back with userId, displayName and avatarUrl null.
type Reply = {
  replyId: string; sk: string; threadId: string; userId: string | null;
  displayName: string | null; avatarUrl: string | null; body: string | null;
  anonymous?: boolean;
  mediaUrl: string | null; gifUrl: string | null; replyTo: ReplyTo | null;
  reactions: Reaction[]; createdAt: string; editedAt: string | null;
  isOwn: boolean; canEdit: boolean; spoiler?: boolean;
  // Own post, within 30 minutes, in a thread that allows deleting (server-decided).
  canDelete?: boolean;
};
type Thread = {
  threadId: string; type: 'THREAD' | 'IRIS_CHAT' | 'BOOK_CLUB'; topicLabel: string | null;
  // Book Club threads only, if the backend includes it (the Lounge card also
  // passes the book in the route params).
  book?: ThreadBook | null;
  body: string | null; authorId: string; authorName: string;
  authorAvatar: string | null; weekId: string | null; replyCount: number;
  createdAt: string; expiresAt: string | null; isOwn: boolean; status?: string;
  // Set once the discussion is closed (e.g. the Book Club at month end).
  closed?: boolean;
  // Admin's "Allow Anonymous Posts": members may post top-level posts anonymously.
  allowsAnonymous?: boolean;
};
type ThreadBook = { workId: string; title: string; author: string; coverUrl: string | null };

const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const normalizeReply = (r: Reply): Reply => ({ ...r, reactions: r.reactions ?? [] });
// A reply-notification target on a later page: read at most this many pages
// to find it.
const DEEP_LINK_MAX_PAGES = 10;

const ANONYMOUS_NAME = 'Anonymous';
const isAnonymous = (r: Pick<Reply, 'anonymous' | 'userId'>) => !!r.anonymous || r.userId === null;
// What to call a reply's author: "Anonymous" when the server withheld the name.
const authorName = (r: Pick<Reply, 'anonymous' | 'userId' | 'displayName'>) =>
  isAnonymous(r) ? ANONYMOUS_NAME : (r.displayName ?? ANONYMOUS_NAME);
// Quoted names are set by the server ("Anonymous" when the parent is anonymous).
// Quotes carry no author id, so a former member is known by name here.
const quotedName = (name: string | null | undefined) =>
  !name || name === ANONYMOUS_NAME ? ANONYMOUS_NAME
    : name === FORMER_MEMBER_NAME ? name : `@${name}`;
// The author's name while you reply to them: "@" for current members only.
const replyingToName = (r: Pick<Reply, 'anonymous' | 'userId' | 'displayName'>) =>
  isAnonymous(r) || r.userId === FORMER_MEMBER_ID ? authorName(r) : `@${authorName(r)}`;
// Blocking hides by userId; anonymous replies have none and are never hidden here.
const isBlocked = (r: Pick<Reply, 'userId'>, blocked: string[]) => r.userId !== null && blocked.includes(r.userId);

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

function Avatar({ url, name, size = 34, isIris = false, anonymous = false }: { url: string | null; name: string; size?: number; isIris?: boolean; anonymous?: boolean }) {
  // Iris's picture opens a chat with her.
  const router = useRouter();
  if (isIris) return (
    <TouchableOpacity onPress={() => router.push('/iris/chat?from=lounge/thread' as any)} accessibilityRole="button" accessibilityLabel="Chat with Iris">
      <Image source={{ uri: IRIS_AVATAR }} style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', borderWidth: 2, borderColor: '#E8D5E5' }} />
    </TouchableOpacity>
  );
  // Anonymous: a plain circle, no photo or initials.
  if (anonymous) return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#DDD5C4' }}
      accessibilityLabel={ANONYMOUS_NAME}
    />
  );
  // User's own avatar — a real upload (profile-photos/), unlike the static Iris asset above.
  if (url) return <OptimizedImage uri={url} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#B83255', alignItems: 'center', justifyContent: 'center' }}>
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

function ReplyCard({ reply, onReact, onReplyTo, onEdit, onDelete, onHidden, onBlock, onToast, threadId, revealed, onReveal }: {
  reply: Reply; onReact: (replyId: string, emoji: string) => void;
  onReplyTo: (reply: Reply) => void; onEdit: (reply: Reply) => void; onDelete: (reply: Reply) => void;
  onHidden: (replyId: string) => void; onBlock: (userId: string) => void; onToast: (msg: string) => void;
  threadId: string; revealed: boolean; onReveal: (replyId: string) => void;
}) {
  const isIris = reply.userId === 'IRIS';
  const anonymous = isAnonymous(reply);
  const name = authorName(reply);
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  // Others' spoilers stay covered (text + image) until tapped; own ones never are.
  const covered = !!reply.spoiler && !reply.isOwn && !revealed;

  return (
    <View style={styles.replyRow}>
      <Avatar url={reply.avatarUrl} name={name} size={34} isIris={isIris} anonymous={anonymous} />
      <View style={styles.replyContent}>
        {reply.replyTo && (
          <View style={styles.replyToBar}>
            <View style={styles.replyToLine} />
            {reply.replyTo.deleted ? (
              // The quoted post was deleted: no name, no text.
              <Text style={styles.replyToText}>↩ deleted comment</Text>
            ) : reply.replyTo.hidden ? (
              // Blocked member's / hidden post: no name, no text.
              <Text style={styles.replyToText}>↩ hidden comment</Text>
            ) : reply.replyTo.spoiler ? (
              <Text style={styles.replyToText}>
                ↩ Replying to <Text style={styles.replyToName}>{quotedName(reply.replyTo.displayName)}</Text> · spoiler
              </Text>
            ) : (
              <Text style={styles.replyToText}>
                <Text style={styles.replyToName}>↩ {quotedName(reply.replyTo.displayName)}</Text>
                {reply.replyTo.bodySnippet && ` ${reply.replyTo.bodySnippet}`}
              </Text>
            )}
          </View>
        )}
        <View style={[styles.bubble, isIris ? styles.irisBubble : styles.userBubble]}>
          <View style={styles.bubbleHeader}>
            <Text style={[styles.bubbleName, isIris && styles.irisBubbleName]}>
              {isIris ? 'Iris' : name}
              {/* Own anonymous posts read just "Anonymous", as others see them. */}
              {reply.isOwn && !isIris && !anonymous && <Text style={styles.youLabel}> · you</Text>}
            </Text>
            <Text style={styles.bubbleTime}>{timeAgo(reply.createdAt)}</Text>
            {reply.editedAt && <Text style={styles.editedLabel}> · edited</Text>}
          </View>
          {!!reply.spoiler && !covered && <SpoilerTag />}
          {covered ? (
            <SpoilerCover onReveal={() => onReveal(reply.replyId)} />
          ) : (
            <>
              {reply.body && <Text style={styles.bubbleBody}>{reply.body}</Text>}
              {reply.mediaUrl && <OptimizedImage uri={reply.mediaUrl} style={styles.bubbleMedia} contentFit="cover" />}
            </>
          )}
        </View>

        <View style={styles.replyActions}>
          <TouchableOpacity onPress={() => onReplyTo(reply)}>
            <Text style={styles.replyActionText}>Reply</Text>
          </TouchableOpacity>
          <Text style={styles.replyActionDot}>·</Text>
          <TouchableOpacity onPress={() => setShowEmojiTray(!showEmojiTray)}>
            <Text style={styles.replyActionText}>React</Text>
          </TouchableOpacity>
          {reply.isOwn && !isIris && reply.canEdit && (
            <>
              <Text style={styles.replyActionDot}>·</Text>
              <TouchableOpacity onPress={() => onEdit(reply)}>
                <Text style={styles.replyActionText}>Edit</Text>
              </TouchableOpacity>
            </>
          )}
          {/* sk is filled in by the refresh just after posting; delete needs it. */}
          {reply.canDelete === true && !!reply.sk && (
            <>
              <Text style={styles.replyActionDot}>·</Text>
              <TouchableOpacity onPress={() => onDelete(reply)}>
                <Text style={styles.replyActionText}>Delete</Text>
              </TouchableOpacity>
            </>
          )}
          {!reply.isOwn && !isIris && (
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

        {showEmojiTray && (
          <EmojiTray style={styles.emojiTray} onPick={(emoji) => { onReact(reply.replyId, emoji); setShowEmojiTray(false); }} />
        )}

        <ReactionBar replyId={reply.replyId} reactions={reply.reactions} onReact={onReact} />
      </View>
    </View>
  );
}

export default function LoungeThreadScreen() {
  const router = useRouter();
  // Back stays on screen while the page scrolls; pinned where the header's spot is.
  const backAnchor = useFloatingBackAnchor();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  const { id, kind, bookWorkId, bookTitle, bookAuthor, bookCover, replyId: replyIdParam } = useLocalSearchParams<{
    id: string; kind?: string; bookWorkId?: string; bookTitle?: string; bookAuthor?: string; bookCover?: string;
    // From a reply notification (via /lounge/reply): scroll to and highlight it.
    replyId?: string;
  }>();
  // Explicitly decode — Expo Router may leave %23 un-decoded, causing the
  // Lambda's startsWith("THREAD#") check to fail and build a broken pk.
  const rawId = Array.isArray(id) ? id[0] : id;
  const threadId = rawId ? decodeURIComponent(rawId) : null;

  // Replies a page at a time (50, oldest first); see useThreadReplies.
  const {
    thread, setThread, replies, setReplies, nextKey, loading, error: loadFailed,
    loadingMore, loadMoreFailed, loadMore, loadUntil, loadRest, reloadLoaded,
  } = useThreadReplies<Thread, Reply>(threadId, normalizeReply);
  const autoLoad = useAutoLoad(!!nextKey, loadMore);
  const error = !threadId ? 'No thread specified.' : loadFailed ? "Couldn't load this thread right now." : null;

  // Book Club: flagged by the Lounge card's route (kind=book_club) or by the
  // thread itself. The book comes from the thread if the backend sends it,
  // else from the route params.
  const routeBook: ThreadBook | null = firstParam(bookWorkId) && firstParam(bookTitle)
    ? {
        workId: firstParam(bookWorkId)!,
        title: firstParam(bookTitle)!,
        author: firstParam(bookAuthor) ?? '',
        coverUrl: firstParam(bookCover) || null,
      }
    : null;
  const isBookClub = firstParam(kind) === 'book_club' || thread?.type === 'BOOK_CLUB' || !!thread?.book;
  const clubBook = isBookClub ? (thread?.book ?? routeBook) : null;
  // The live book's thread, while Between the Lines is available for it: this is
  // "Before We Begin". Past months' threads are closed and stay Community Read.
  const openThread = !!thread && thread.status !== 'closed' && thread.closed !== true;
  const beforeWeBegin = !!useOpenLines(openThread && clubBook ? clubBook.workId : '').open;
  const replySource = isBookClub ? 'book_club' : 'lounge_reply';
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Reply | null>(null);
  const [editingReply, setEditingReply] = useState<Reply | null>(null);
  const [editText, setEditText] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  // Spoiler flag for the composer and for the reply being edited.
  const [spoiler, setSpoiler] = useState(false);
  const [editSpoiler, setEditSpoiler] = useState(false);
  // Composer's "Post anonymously" (top-level posts only; never on a direct reply).
  const [postAnonymous, setPostAnonymous] = useState(false);
  const { isRevealed, reveal } = useSpoilerReveal();
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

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

  // Reload after the server says a post is gone (reply to / edit a deleted
  // post): as many pages as were loaded, so the member keeps their place.
  const reloadThread = useCallback(() => { reloadLoaded(); }, [reloadLoaded]);

  // A deleted post leaves the list; quotes of it become "deleted comment".
  const removeDeletedReply = useCallback((replyId: string, lowerCount: boolean) => {
    setReplies((prev) => prev
      .filter((r) => r.replyId !== replyId)
      .map((r) => r.replyTo?.replyId === replyId
        ? { ...r, replyTo: { replyId, deleted: true, displayName: null, bodySnippet: null } }
        : r));
    if (lowerCount) setThread((t) => (t ? { ...t, replyCount: Math.max(0, t.replyCount - 1) } : t));
    setReplyingTo((cur) => (cur?.replyId === replyId ? null : cur));
    setEditingReply((cur) => (cur?.replyId === replyId ? null : cur));
  }, []);

  // Hidden by this member: it leaves their list, and their quotes of it read
  // "hidden comment" (as the server sends them next load). The count stays.
  const handleHidden = useCallback((replyId: string) => {
    setReplies((prev) => prev
      .filter((r) => r.replyId !== replyId)
      .map((r) => r.replyTo?.replyId === replyId
        ? { ...r, replyTo: { replyId, hidden: true, displayName: null, bodySnippet: null } }
        : r));
    setReplyingTo((cur) => (cur?.replyId === replyId ? null : cur));
  }, []);

  const handleDelete = useCallback((reply: Reply) => {
    if (!threadId || !reply.sk) return;
    confirmDeletePost(async () => {
      const result = await deletePost(threadId, reply.replyId, reply.sk);
      if (result.removed) removeDeletedReply(reply.replyId, result.deletedNow);
      showToast(result.message);
    });
  }, [threadId, removeDeletedReply, showToast]);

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

  const targetReplyId = firstParam(replyIdParam) ?? null;

  // Opened from a reply notification: once the first page is in, load later
  // pages until the reply is found (at most DEEP_LINK_MAX_PAGES). If every
  // page is loaded and it isn't there, it was deleted: the thread opens at the
  // top with a note. Replies from blocked members count as present. Runs once.
  const [targetSearched, setTargetSearched] = useState(false);
  const targetSearchStarted = useRef(false);
  useEffect(() => {
    if (targetSearchStarted.current || loading || !thread) return;
    targetSearchStarted.current = true;
    if (!targetReplyId) { setTargetSearched(true); return; }
    loadUntil(targetReplyId, DEEP_LINK_MAX_PAGES).then((outcome) => {
      setTargetSearched(true);
      if (outcome === 'missing') showToast(COMMENT_DELETED_MESSAGE);
    });
  }, [loading, thread, targetReplyId, loadUntil, showToast]);

  // Scrolls to the target once the search is done (it gives up quietly if
  // the reply isn't loaded).
  const replyAnchor = useReplyAnchor(
    scrollRef,
    targetReplyId,
    !loading && !!thread && targetSearched,
    replies.filter((r) => !isBlocked(r, blockedUsers)).map((r) => r.replyId),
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

  const handleReplyTo = useCallback((reply: Reply) => {
    if (requireAccount('reply', { source: replySource })) return;
    Haptics.selectionAsync();
    setReplyingTo(reply);
    // Direct replies are never anonymous.
    setPostAnonymous(false);
  }, [requireAccount, replySource]);

  const handleEdit = useCallback((reply: Reply) => {
    if (requireAccount('reply', { source: replySource })) return;
    setEditingReply(reply);
    setEditText(reply.body ?? '');
    setEditSpoiler(!!reply.spoiler);
  }, [requireAccount, replySource]);

  // A 403 "This discussion is closed." means the thread closed while open
  // here — flip to the closed state so the composer goes away.
  const markClosed = useCallback(() => {
    setThread((t) => (t ? { ...t, closed: true } : t));
    setEditingReply(null);
  }, []);

  const submitReply = async () => {
    if (submitting || !text.trim()) return;
    if (requireAccount('reply', { source: replySource })) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Never quote a spoiler's text — flag the quote instead.
      const replyToPayload = replyingTo ? (replyingTo.spoiler ? {
        replyId: replyingTo.replyId,
        displayName: replyingTo.displayName,
        spoiler: true,
      } : {
        replyId: replyingTo.replyId,
        displayName: replyingTo.displayName,
        bodySnippet: replyingTo.body ? replyingTo.body.slice(0, 120) : null,
      }) : null;
      // Top-level only, and only where the discussion allows it (the server
      // rejects it anywhere else).
      const sentAnonymous = postAnonymous && !replyingTo && !!thread?.allowsAnonymous;

      const res = await apiPost<{ result: string; message: string; reply?: Reply }>(
        '/lounge/thread/reply',
        // Spoiler marking is for the Community Read only.
        {
          threadId, content: text.trim(), replyTo: replyToPayload,
          ...(isBookClub && spoiler ? { spoiler: true } : {}),
          ...(sentAnonymous ? { anonymous: true } : {}),
        }
      );

      if (res.result === 'published' && res.reply) {
        // anonymous falls back to what was sent, so a just-posted anonymous post
        // never flashes the member's name.
        const posted: Reply = {
          ...res.reply, spoiler: res.reply.spoiler ?? spoiler, anonymous: res.reply.anonymous ?? sentAnonymous,
          reactions: [], editedAt: null, canEdit: true, sk: res.reply.sk ?? '',
        };
        setText('');
        setSpoiler(false);
        setPostAnonymous(false);
        setReplyingTo(null);
        // Newer replies not loaded yet: load them first, so the new reply lands
        // at the true end, after everyone else's. Those pages also bring a
        // fresh reply count; otherwise count it here.
        const pagesRead = await loadRest();
        setReplies((prev) => prev.some((r) => r.replyId === posted.replyId)
          ? prev.map((r) => (r.replyId === posted.replyId ? { ...r, anonymous: r.anonymous ?? posted.anonymous } : r))
          : [...prev, posted]);
        if (pagesRead === 0) setThread((t) => (t ? { ...t, replyCount: t.replyCount + 1 } : t));
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
        // loungePostThreadReply v6+ returns sk / canEdit / canDelete. Older
        // versions don't: reload the loaded pages to get them (Edit / Delete).
        if (!res.reply.sk) setTimeout(() => { reloadLoaded(); }, 1200);
      } else if (res.result === 'rejected_minor') {
        setSubmitError("That reply didn't quite fit the vibe — give it another go! 💛");
      }
    } catch (err) {
      if (isThreadClosedError(err)) markClosed();
      else if (replyingTo && apiErrorStatus(err) === 400 && /deleted/i.test(apiErrorMessage(err, ''))) {
        // "That comment was deleted.": keep the text, drop the quote, refresh.
        setSubmitError(apiErrorMessage(err, 'That comment was deleted.'));
        setReplyingTo(null);
        reloadThread();
      }
      else setSubmitError('Something went wrong. Try again in a moment.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitEdit = async () => {
    if (!editingReply || !editText.trim() || editSubmitting) return;
    if (requireAccount('reply', { source: replySource })) return;
    setEditError(null);
    setEditSubmitting(true);
    try {
      const res = await apiPost<{ result: string; reply?: { replyId: string; body: string; editedAt: string; canEdit: boolean; spoiler?: boolean } }>(
        '/lounge/thread/edit',
        { threadId, replyId: editingReply.replyId, sk: editingReply.sk, content: editText.trim(), spoiler: editSpoiler }
      );
      if (res.result === 'updated' && res.reply) {
        setReplies((prev) => prev.map((r) => r.replyId === editingReply.replyId ? { ...r, body: res.reply!.body, editedAt: res.reply!.editedAt, canEdit: res.reply!.canEdit, spoiler: res.reply!.spoiler ?? editSpoiler } : r));
        setEditingReply(null);
        setEditText('');
      } else {
        setEditError("Couldn't save your edit. Please try again.");
      }
    } catch (err) {
      if (isThreadClosedError(err)) markClosed();
      else if (apiErrorStatus(err) === 409) {
        // "This post was deleted.": close the editor and refresh.
        setEditingReply(null);
        setEditText('');
        showToast(apiErrorMessage(err, 'This post was deleted.'));
        reloadThread();
      }
      else setEditError("Couldn't save your edit. Please try again.");
    } finally {
      setEditSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.loadingText}>Pulling up the conversation…</Text>
      </View>
    );
  }

  if (error || !thread) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl }]}>
        <Text style={styles.errorText}>{error ?? "This thread couldn't be found."}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.backLink}>
          <Text style={styles.backLinkText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isIrisChat = thread.type === 'IRIS_CHAT';
  // Iris also authors non-chat threads (e.g. Book Club); show her photo and name style there too.
  const authorIsIris = isIrisChat || thread.authorId === 'IRIS';
  const isClosed = thread.status === 'closed' || thread.closed === true;

  const visibleReplies = replies.filter((r) => !isBlocked(r, blockedUsers));
  // "Post anonymously": top-level posts only, in discussions that allow it.
  const canPostAnonymously = !!thread.allowsAnonymous && !replyingTo;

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
      {/* REPLIES + THREAD CARD (all in one scroll) */}
      <FloatingBackButton anchor={backAnchor} fallbackHref="/(tabs)/lounge" />
      <ScrollView
        ref={scrollRef}
        style={styles.replies}
        contentContainerStyle={styles.repliesContent}
        showsVerticalScrollIndicator={false}
        // Next page as the member nears the bottom (also after a short page).
        {...autoLoad}
      >
        {/* Thread card at top of scroll */}
        <View style={[styles.threadCard, isIrisChat && styles.threadCardIris]}>
          <View style={styles.threadCardHeader}>
            <FloatingBackSpot anchor={backAnchor} />
            <Text style={[styles.threadCardLabel, isIrisChat && styles.threadCardLabelIris]}>
              {isIrisChat ? 'Iris Has Thoughts' : beforeWeBegin ? 'Before We Begin' : isBookClub ? 'Community Read' : thread.topicLabel ?? 'Discussion'}
            </Text>
            {/* Kept (empty at 0) so the space-between header layout doesn't shift. */}
            <Text style={styles.threadCardReplies}>{thread.replyCount > 0 ? `${thread.replyCount} ${thread.replyCount === 1 ? 'reply' : 'replies'}` : ''}</Text>
          </View>
          {clubBook && (
            <TouchableOpacity
              style={styles.clubBook}
              activeOpacity={0.85}
              onPress={() => router.push(`/book?workId=${encodeURIComponent(clubBook.workId)}` as any)}
            >
              {clubBook.coverUrl ? (
                <Image source={{ uri: clubBook.coverUrl }} style={styles.clubBookCover} contentFit="cover" />
              ) : (
                <View style={[styles.clubBookCover, styles.clubBookCoverEmpty]}><Text>📖</Text></View>
              )}
              <View style={styles.clubBookText}>
                <Text style={styles.clubBookEyebrow}>Book of the Month</Text>
                <Text style={styles.clubBookTitle} numberOfLines={2}>{clubBook.title}</Text>
                {!!clubBook.author && <Text style={styles.clubBookAuthor} numberOfLines={1}>by {clubBook.author}</Text>}
              </View>
            </TouchableOpacity>
          )}
          <View style={styles.threadCardAuthor}>
            <Avatar url={thread.authorAvatar} name={thread.authorName} size={34} isIris={authorIsIris} />
            <View>
              <Text style={[styles.threadCardAuthorName, authorIsIris && styles.threadCardAuthorNameIris]}>
                {authorIsIris ? 'Iris' : thread.authorName}
              </Text>
              {/* Not on Community Read: its opening post is written weeks ahead. */}
              {!isBookClub && <Text style={styles.threadCardTime}>{timeAgo(thread.createdAt)}</Text>}
            </View>
          </View>
          {thread.body && (
            <Text style={styles.threadCardBody}>
              {boldParts(thread.body).map((part, i) => (part.bold ? <Text key={i} style={styles.threadCardBold}>{part.text}</Text> : part.text))}
            </Text>
          )}
        </View>
        <View style={styles.threadDivider} />
        {replies.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Be the first to spill…</Text>
            <Text style={styles.emptySubtitle}>No replies yet. The floor is yours.</Text>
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
                  style={styles.editInput}
                  autoFocus
                />
                {/* Community Read only. Elsewhere the reply keeps whatever spoiler
                    flag it already has (editSpoiler starts from it). */}
                {isBookClub && (
                  <View style={styles.editSpoilerRow}>
                    <SpoilerToggle value={editSpoiler} onChange={setEditSpoiler} disabled={editSubmitting} />
                  </View>
                )}
                <View style={styles.editActions}>
                  <TouchableOpacity onPress={() => { setEditingReply(null); setEditText(''); setEditError(null); }} style={styles.editCancelButton} disabled={editSubmitting}>
                    <Text style={styles.editCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={submitEdit} style={[styles.editSaveButton, editSubmitting && { backgroundColor: '#DDD5C4' }]} disabled={editSubmitting}>
                    <Text style={styles.editSaveText}>{editSubmitting ? 'Saving…' : 'Save'}</Text>
                  </TouchableOpacity>
                </View>
                {editError ? (
                  <Text style={styles.editErrorText}>{editError}</Text>
                ) : null}
              </View>
            ) : (
              <ReplyCard reply={reply} onReact={handleReact} onReplyTo={handleReplyTo} onEdit={handleEdit} onDelete={handleDelete} onHidden={handleHidden} onBlock={handleBlock} onToast={showToast} threadId={threadId!}
                revealed={isRevealed(reply.replyId)} onReveal={reveal} />
            )}
            </ReplyAnchor>
          ))
        )}
        <LoadMoreReplies hasMore={!!nextKey} loading={loadingMore} failed={loadMoreFailed} onPress={() => { loadMore(); }} />
        <View style={{ height: spacing.xl }} />
      </ScrollView>

      {/* COMPOSER */}
      {isClosed ? (
        <View style={[styles.closedBar, { paddingBottom: spacing.sm }]}>
          <View style={styles.closedPill}>
            <Text style={styles.closedEmoji}>🔒</Text>
            <Text style={styles.closedText}>{thread.closed ? THREAD_CLOSED_MESSAGE : 'This conversation has closed'}</Text>
          </View>
          <Text style={styles.closedSubtext}>Thanks for being part of it ✦</Text>
        </View>
      ) : (
        <View style={[styles.composer, { paddingBottom: spacing.sm }]}>
          {replyingTo && (
            <View style={styles.replyingToBar}>
              <Text style={styles.replyingToText}>
                ↩ Replying to <Text style={styles.replyingToName}>{replyingToName(replyingTo)}</Text>{replyingTo.spoiler ? ' · spoiler' : ''}
              </Text>
              <TouchableOpacity onPress={() => setReplyingTo(null)}>
                <Text style={styles.replyingToClose}>✕</Text>
              </TouchableOpacity>
            </View>
          )}

          {showEmojiTray && (
            <EmojiTray style={styles.composerEmojiTray} onPick={(emoji) => { setText((prev) => prev + emoji); setShowEmojiTray(false); }} />
          )}

          {submitError && <Text style={styles.submitError}>{submitError}</Text>}

          {/* Spoiler marking: Community Read only. */}
          {isBookClub && (
            <View style={styles.composerMeta}>
              <SpoilerToggle value={spoiler} onChange={setSpoiler} disabled={submitting} />
              <Text style={styles.composerHint}>
                {beforeWeBegin
                  ? 'This is our spoiler-free zone. Save the details for the chapters. 💕'
                  : 'Mark spoilers so everyone can read at their own pace.'}
              </Text>
            </View>
          )}

          {/* Post anonymously: top-level posts in discussions that allow it. */}
          {canPostAnonymously && (
            <View style={styles.composerMeta}>
              <TouchableOpacity
                onPress={() => setPostAnonymous((v) => !v)}
                disabled={submitting}
                accessibilityRole="switch"
                accessibilityState={{ checked: postAnonymous, disabled: submitting }}
                style={[styles.anonToggle, postAnonymous && styles.anonToggleOn]}
              >
                <Text style={[styles.anonToggleText, postAnonymous && styles.anonToggleTextOn]}>
                  {postAnonymous ? '🔒 Posting anonymously' : '🔒 Post anonymously'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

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
              placeholder={replyingTo
                ? `Reply to ${replyingToName(replyingTo)}…`
                : 'Add to the conversation…'}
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
  backButton: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
  threadCard: { backgroundColor: '#FDFAF6', borderRadius: 20, padding: spacing.md, borderWidth: 1, borderColor: '#DDD5C4', marginBottom: spacing.sm },
  threadDivider: { height: 1, backgroundColor: 'rgba(196,168,130,0.25)', marginBottom: spacing.sm },
  threadCardIris: { borderColor: '#E8D5E5' },
  clubBook: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginBottom: spacing.sm, padding: spacing.sm, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#F0E2E6' },
  clubBookCover: { width: 44, height: 66, borderRadius: 6, backgroundColor: '#E6EAF0' },
  clubBookCoverEmpty: { alignItems: 'center', justifyContent: 'center' },
  clubBookText: { flex: 1 },
  clubBookEyebrow: { fontSize: 9, letterSpacing: 1.4, textTransform: 'uppercase', color: '#B83255', fontFamily: 'Nunito_700Bold', marginBottom: 2 },
  clubBookTitle: { fontSize: 14, color: '#1A1A2E', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 18 },
  clubBookAuthor: { fontSize: 11, color: '#6A5550', marginTop: 1 },
  threadCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  threadCardLabel: { flex: 1, fontSize: 9, letterSpacing: 1.8, textTransform: 'uppercase', color: '#B09A7E', fontFamily: 'Nunito_700Bold' },
  threadCardLabelIris: { color: '#9B6B9B' },
  threadCardReplies: { fontSize: 11, color: '#C4A882', fontFamily: 'Nunito_600SemiBold', flexShrink: 0, marginLeft: 8 },
  threadCardAuthor: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  threadCardAuthorName: { fontSize: 12, fontFamily: 'Nunito_700Bold', color: '#B83255' },
  threadCardAuthorNameIris: { color: '#9B6B9B' },
  threadCardTime: { fontSize: 11, color: '#C4A882', fontFamily: 'Nunito_400Regular' },
  threadCardBold: { fontFamily: 'Nunito_700Bold_Italic' },
  threadCardBody: { fontSize: 14, color: '#3A2C28', fontFamily: 'Nunito_400Regular_Italic', lineHeight: 21 },
  replies: { flex: 1 },
  repliesContent: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: 120 },
  emptyState: { paddingVertical: 64, alignItems: 'center', gap: spacing.sm },
  emptyTitle: { fontSize: 22, color: '#C4A882', fontStyle: 'italic' },
  emptySubtitle: { fontSize: 13, color: '#B09A7E' },
  replyRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  replyContent: { flex: 1 },
  replyToBar: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginBottom: spacing.xs },
  replyToLine: { width: 2, borderRadius: 1, backgroundColor: '#C4A882', opacity: 0.5, alignSelf: 'stretch', minHeight: 16 },
  replyToText: { fontSize: 11, color: '#B09A7E', flex: 1 },
  replyToName: { fontWeight: '600', color: '#C4A882' },
  bubble: { borderRadius: 16, borderTopLeftRadius: 4, padding: spacing.md, marginBottom: spacing.xs },
  userBubble: { backgroundColor: '#FDFAF6', borderWidth: 1, borderColor: '#EDE8DF' },
  irisBubble: { backgroundColor: '#FDFAF6', borderWidth: 1, borderColor: '#E8D5E5' },
  bubbleHeader: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, marginBottom: spacing.xs, flexWrap: 'wrap' },
  bubbleName: { fontSize: 12, fontFamily: 'Nunito_700Bold', color: '#B83255' },
  irisBubbleName: { color: '#9B6B9B' },
  youLabel: { color: '#C4A882', fontFamily: 'Nunito_400Regular' },
  bubbleTime: { fontSize: 11, color: '#C4A882', fontFamily: 'Nunito_400Regular' },
  editedLabel: { fontSize: 10, color: '#C4A882', fontFamily: 'Nunito_400Regular_Italic' },
  bubbleBody: { fontSize: 14, color: '#3A2C28', lineHeight: 21, fontFamily: 'Nunito_400Regular' },
  bubbleMedia: { width: '100%', height: 200, borderRadius: 12, marginTop: spacing.sm },
  replyActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.xs, marginBottom: spacing.xs },
  replyActionText: { fontSize: 11, color: '#B09A7E' },
  replyActionDot: { fontSize: 10, color: '#C4A882' },
  emojiTray: { padding: spacing.sm, backgroundColor: '#F5F0EB', borderRadius: radius.md, marginBottom: spacing.xs },
  reactionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  reactionButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#F5F0EB', borderWidth: 1, borderColor: 'transparent' },
  reactionButtonActive: { backgroundColor: 'rgba(184,50,85,0.1)', borderColor: 'rgba(184,50,85,0.35)' },
  reactionEmoji: { fontSize: 11 },
  reactionCount: { fontSize: 11, fontWeight: '600', color: '#6A5550' },
  reactionCountActive: { color: '#B83255' },
  editContainer: { marginHorizontal: spacing.md, marginBottom: spacing.md },
  editInput: { backgroundColor: '#FDFAF6', borderRadius: radius.md, borderWidth: 1, borderColor: '#B83255', padding: spacing.md, fontSize: 14, color: '#3A2C28', minHeight: 80 },
  editSpoilerRow: { marginTop: spacing.sm },
  composerMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  // Matches the spoiler toggle (components/lounge/Spoiler.tsx).
  anonToggle: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: '#DDD5C4', backgroundColor: '#FDFAF6' },
  anonToggleOn: { borderColor: '#B83255', backgroundColor: '#FDF0F4' },
  anonToggleText: { fontSize: 11, color: '#9C8F7E', fontFamily: 'Nunito_600SemiBold' },
  anonToggleTextOn: { color: '#B83255', fontFamily: 'Nunito_700Bold' },
  composerHint: { flex: 1, minWidth: 160, fontSize: 11, color: '#B09A7E', fontFamily: 'Nunito_400Regular_Italic' },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm },
  editCancelButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#F5F0EB' },
  editCancelText: { fontSize: 11, fontWeight: '600', color: '#6A5550' },
  editSaveButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#B83255' },
  editSaveText: { fontSize: 11, fontWeight: '600', color: '#fff' },
  editErrorText: { fontSize: 11, color: '#ef4444', marginTop: 6, fontFamily: 'Nunito_400Regular', lineHeight: 16 },
  closedBar: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, alignItems: 'center', gap: spacing.xs, borderTopWidth: 1, borderTopColor: 'rgba(196,168,130,0.3)', backgroundColor: '#F0EDE4' },
  closedPill: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: 'rgba(196,168,130,0.15)', borderRadius: 999, paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(196,168,130,0.3)' },
  closedEmoji: { fontSize: 16 },
  closedText: { fontSize: 13, color: '#B09A7E' },
  closedSubtext: { fontSize: 11, color: '#C4A882' },
  composer: { borderTopWidth: 1, borderTopColor: 'rgba(196,168,130,0.3)', backgroundColor: '#F0EDE4', paddingTop: spacing.sm },
  replyingToBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  replyingToText: { fontSize: 11, color: '#C4A882' },
  replyingToName: { fontWeight: '600', color: '#B83255' },
  replyingToClose: { fontSize: 12, color: '#B09A7E' },
  composerEmojiTray: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  submitError: { fontSize: 12, color: '#B83255', paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.sm },
  composerButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F5F0EB', alignItems: 'center', justifyContent: 'center' },
  composerButtonActive: { backgroundColor: 'rgba(184,50,85,0.1)' },
  composerButtonEmoji: { fontSize: 18 },
  composerInput: { flex: 1, backgroundColor: '#FDFAF6', borderRadius: 20, paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, color: '#3A2C28', borderWidth: 1, borderColor: '#DDD5C4', maxHeight: 100 },
  sendButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#B83255', alignItems: 'center', justifyContent: 'center' },
  sendButtonDisabled: { backgroundColor: '#DDD5C4' },
  sendButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  loadingText: { fontSize: 14, color: '#B09A7E', marginTop: spacing.sm },
  errorText: { fontSize: 14, color: '#6A5550', textAlign: 'center' },
  backLink: { marginTop: spacing.md },
  backLinkText: { fontSize: 14, color: '#B83255', textDecorationLine: 'underline' },
  toast: {
    position: 'absolute', top: 60, left: 20, right: 20, zIndex: 999,
    backgroundColor: '#1A1A2E', borderRadius: 12, paddingHorizontal: spacing.md,
    paddingVertical: 10, alignItems: 'center',
  },
  toastText: { fontSize: 13, color: '#FDFAF6', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
});