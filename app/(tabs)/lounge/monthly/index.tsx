import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Keyboard,
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import LoungeTopBar from '../../../../components/lounge/LoungeTopBar';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { useLightStatusBarWhileFocused } from '../../../../lib/statusBarTone';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet, apiPost } from '../../../../lib/api';
import { useGuest } from '../../../../lib/useGuest';
import { spacing, radius, colors } from '../../../../lib/theme';
import { usePlayroom } from '../../../../lib/playroomPage';
import { confirmDeletePost } from '../../../../components/lounge/deletePost';
import { editConfession, deleteConfession } from '../../../../components/lounge/confessionActions';
import ConfessionSupportView from '../../../../components/lounge/ConfessionSupportView';
import type { ConfessionSupport } from '../../../../lib/confessions';
import { timeAgo } from '../../../../lib/dateUtils';
import { REPLIES_ON, loadTalks, reactToTalk, toggleTalkReaction, type Talk } from '../../../../lib/confessionReplies';
import TalkCard from '../../../../components/lounge/TalkCard';

const EMOJI_TRAY = ['❤️', '😂', '😭', '🔥', '👏', '✨', '😍', '💀', '🫶', '📚'];

type Reaction = { emoji: string; count: number; reactedByMe: boolean };
type Submission = {
  sk: string;
  content: string;
  createdAt: string;
  isOwn: boolean;
  reactions: Reaction[];
  // Own, published, within 30 minutes (server-decided).
  canEdit?: boolean;
  canDelete?: boolean;
  editedAt?: string | null;
};

function ConfessionCard({ submission, promptId, onReact, onUpdated, onDelete, onGone, onSupport }: {
  submission: Submission;
  promptId: string;
  onReact: (sk: string, emoji: string) => void;
  onUpdated: (sk: string, content: string, editedAt: string) => void;
  onDelete: (submission: Submission) => void;
  // Deleted meanwhile (409): remove it and refresh.
  onGone: (sk: string, message: string) => void;
  // An edit refused with support: the wall shows it over the page.
  onSupport: (message: string, support: ConfessionSupport) => void;
}) {
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const startEdit = () => {
    setEditText(submission.content);
    setEditError(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (saving || !editText.trim()) return;
    setSaving(true);
    setEditError(null);
    const result = await editConfession(promptId, submission.sk, editText.trim());
    setSaving(false);
    if (result.kind === 'updated') {
      onUpdated(submission.sk, result.content, result.editedAt);
      setEditing(false);
    } else if (result.kind === 'gone') {
      setEditing(false);
      onGone(submission.sk, result.message);
    } else if (result.kind === 'rejected' && result.support) {
      onSupport(result.message, result.support);
    } else {
      // Refused or an error: the original stays.
      setEditError(result.message);
    }
  };

  if (editing) {
    return (
      <View style={styles.confessionCard}>
        <TextInput
          value={editText}
          onChangeText={setEditText}
          multiline
          autoFocus
          style={styles.editInput}
          placeholderTextColor="rgba(196,168,130,0.5)"
        />
        {editError && <Text style={styles.editError} accessibilityLiveRegion="polite">{editError}</Text>}
        <View style={styles.editActions}>
          <TouchableOpacity onPress={() => setEditing(false)} style={styles.editCancelButton} disabled={saving}>
            <Text style={styles.editCancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={saveEdit}
            style={[styles.editSaveButton, (saving || !editText.trim()) && styles.editSaveButtonDisabled]}
            disabled={saving || !editText.trim()}
          >
            <Text style={styles.editSaveText}>{saving ? 'Saving…' : 'Save'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.confessionCard}>
      <Text style={styles.confessionText}>{submission.content}</Text>
      <Text style={styles.confessionTime}>
        {timeAgo(submission.createdAt)}{submission.editedAt ? ' · edited' : ''}
      </Text>

      {/* Own confession: Edit / Delete while the server allows them. */}
      {submission.isOwn && (submission.canEdit === true || submission.canDelete === true) && (
        <View style={styles.ownActions}>
          {submission.canEdit === true && (
            <TouchableOpacity onPress={startEdit} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.ownActionText}>Edit</Text>
            </TouchableOpacity>
          )}
          {submission.canDelete === true && (
            <TouchableOpacity onPress={() => onDelete(submission)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.ownActionText}>Delete</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {submission.reactions?.length > 0 && (
        <View style={styles.reactionBar}>
          {submission.reactions.map((r) => (
            <TouchableOpacity
              key={r.emoji}
              style={[styles.reactionButton, r.reactedByMe && styles.reactionButtonActive]}
              onPress={() => onReact(submission.sk, r.emoji)}
            >
              <Text style={styles.reactionEmoji}>{r.emoji}</Text>
              <Text style={[styles.reactionCount, r.reactedByMe && styles.reactionCountActive]}>{r.count}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <TouchableOpacity onPress={() => setShowEmojiTray(!showEmojiTray)}>
        <Text style={styles.reactButton}>React 😊</Text>
      </TouchableOpacity>

      {showEmojiTray && (
        <View style={styles.emojiTray}>
          {EMOJI_TRAY.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.emojiButton}
              onPress={() => { onReact(submission.sk, emoji); setShowEmojiTray(false); }}
            >
              <Text style={styles.emojiText}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

// The confessions with replies and the way to past ones (REPLIES_ON only).
function TalkList() {
  const router = useRouter();
  const { requireAccount } = useGuest();
  const [talks, setTalks] = useState<Talk[] | null>(null);
  // Again on return, for replies and reactions added on the next screen.
  useFocusEffect(useCallback(() => { loadTalks(false).then(setTalks).catch(() => setTalks((t) => t ?? [])); }, []));
  const react = (id: string, emoji: string) => {
    if (requireAccount('react', { source: 'confession' })) return;
    setTalks((prev) => prev?.map((t) => (t.id === id ? { ...t, reactions: toggleTalkReaction(t.reactions, emoji) } : t)) ?? prev);
    reactToTalk(id, emoji).catch(() => {});
  };
  return (
    <View style={styles.list}>
      <TouchableOpacity style={styles.pastLink} onPress={() => router.push('/(tabs)/lounge/monthly/past' as any)} accessibilityRole="button">
        <Text style={styles.pastLinkText}>Past Confessions  →</Text>
      </TouchableOpacity>
      {!talks ? <ActivityIndicator color="#C4A882" /> : talks.length === 0 ? (
        <Text style={styles.emptyText}>No confessions yet. Be the first!</Text>
      ) : talks.map((t) => (
        <TalkCard
          key={t.id}
          talk={t}
          onReact={(emoji) => react(t.id, emoji)}
          onOpen={() => router.push(`/(tabs)/lounge/monthly/replies?id=${encodeURIComponent(t.id)}` as any)}
        />
      ))}
    </View>
  );
}

export default function MonthlyWallScreen() {
  const router = useRouter();
  // Midnight page: light status-bar icons.
  useLightStatusBarWhileFocused();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  const { promptId } = useLocalSearchParams<{ promptId: string }>();
  // PlayRoom months (Pillow Talk) call the wall "Behind Closed Doors".
  const title = usePlayroom() ? 'Behind Closed Doors' : 'Confession Wall';
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const [support, setSupport] = useState<{ message: string; support: ConfessionSupport } | null>(null);
  const closeSupport = useCallback(() => setSupport(null), []);
  const handleSupport = useCallback((message: string, s: ConfessionSupport) => {
    Keyboard.dismiss();
    setSupport({ message, support: s });
  }, []);

  const loadSubmissions = useCallback(() => {
    if (!promptId) return Promise.resolve();
    return apiGet<{ submissions: Submission[] }>(`/lounge/monthly/submissions?promptId=${promptId}`)
      .then((res) => setSubmissions(res.submissions ?? []))
      .catch(() => {});
  }, [promptId]);

  useEffect(() => {
    if (!promptId || REPLIES_ON) return;
    loadSubmissions().finally(() => setLoading(false));
  }, [promptId, loadSubmissions]);

  const handleUpdated = useCallback((sk: string, content: string, editedAt: string) => {
    setSubmissions((prev) => prev.map((s) => (s.sk === sk ? { ...s, content, editedAt } : s)));
  }, []);

  // Deleted meanwhile (409 on edit or delete): remove it, say so, refresh.
  const handleGone = useCallback((sk: string, message: string) => {
    setSubmissions((prev) => prev.filter((s) => s.sk !== sk));
    showToast(message);
    loadSubmissions();
  }, [showToast, loadSubmissions]);

  // The wall shows no count; the Lounge cards' count and the submit box come
  // back with the Lounge's refresh when the member returns there.
  const handleDelete = useCallback((submission: Submission) => {
    if (!promptId) return;
    confirmDeletePost(async () => {
      const result = await deleteConfession(promptId, submission.sk);
      if (!result.removed) { showToast(result.message); return; }
      if (result.deletedNow) {
        setSubmissions((prev) => prev.filter((s) => s.sk !== submission.sk));
        showToast(result.message);
      } else {
        handleGone(submission.sk, result.message);
      }
    });
  }, [promptId, showToast, handleGone]);

  const handleReact = useCallback(async (sk: string, emoji: string) => {
    if (requireAccount('react', { source: 'confession' })) return;
    setSubmissions((prev) => prev.map((s) => {
      if (s.sk !== sk) return s;
      const existing = s.reactions?.find((r) => r.emoji === emoji);
      if (existing) {
        return {
          ...s, reactions: s.reactions
            .map((r) => r.emoji === emoji ? { ...r, count: r.reactedByMe ? r.count - 1 : r.count + 1, reactedByMe: !r.reactedByMe } : r)
            .filter((r) => r.count > 0),
        };
      }
      return { ...s, reactions: [...(s.reactions ?? []), { emoji, count: 1, reactedByMe: true }] };
    }));
    try { await apiPost('/lounge/confession/react', { submissionSk: sk, emoji }); } catch {}
  }, [requireAccount]);

  return (
    <>
    {support && <ConfessionSupportView message={support.message} support={support.support} onDone={closeSupport} />}
    {/* Hidden, not removed, under the support view: their edit is kept. */}
    <View style={[styles.container, { paddingTop: insets.top }, support && styles.hidden]}>
      {toast && (
        <View style={[styles.toast, { top: insets.top + spacing.sm }]} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      {/* Stays put while the confessions scroll below it. */}
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>{title}</Text>
      </LoungeTopBar>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {REPLIES_ON ? <TalkList /> : loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
        ) : submissions.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No confessions yet. Be the first!</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {submissions.map((s) => (
              <ConfessionCard
                key={s.sk}
                submission={s}
                promptId={promptId!}
                onReact={handleReact}
                onUpdated={handleUpdated}
                onDelete={handleDelete}
                onGone={handleGone}
                onSupport={handleSupport}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
    </>
  );
}

const PAGE_BG = '#1A1A2E';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  hidden: { display: 'none' },
  scrollContent: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  backButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(196,168,130,0.15)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 32, color: '#fff', fontFamily: 'Nunito_700Bold_Italic', flexShrink: 1 },
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  pastLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingHorizontal: spacing.md, marginBottom: spacing.xs },
  pastLinkText: { fontSize: 15, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
  emptyState: { paddingTop: 64, alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#C4A882' },
  confessionCard: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  confessionText: { fontSize: 15, color: 'rgba(255,255,255,0.8)', lineHeight: 22, fontStyle: 'italic', marginBottom: spacing.sm },
  confessionTime: { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: spacing.sm },
  reactionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.xs },
  reactionButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: 'rgba(255,255,255,0.08)' },
  reactionButtonActive: { backgroundColor: 'rgba(184,50,85,0.2)' },
  reactionEmoji: { fontSize: 12 },
  reactionCount: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  reactionCountActive: { color: '#F5A3BC' },
  reactButton: { fontSize: 11, color: 'rgba(196,168,130,0.7)', marginTop: spacing.xs },
  emojiTray: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm },
  emojiButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 18 },
  // Own confession: Edit / Delete and the inline editor.
  ownActions: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xs },
  ownActionText: { fontSize: 11, color: 'rgba(196,168,130,0.85)', fontFamily: 'Nunito_600SemiBold' },
  editInput: {
    backgroundColor: 'rgba(253,250,246,0.07)', borderRadius: radius.md, borderWidth: 1,
    borderColor: 'rgba(196,168,130,0.3)', padding: spacing.md, fontSize: 15, color: '#FDFAF6',
    fontStyle: 'italic', lineHeight: 22, minHeight: 100, maxHeight: 220, textAlignVertical: 'top',
  },
  editError: { fontSize: 15, lineHeight: 22, color: '#F5A3BC', marginTop: spacing.sm },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm },
  editCancelButton: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  editCancelText: { fontSize: 13, fontWeight: '600', color: '#C4A882' },
  editSaveButton: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: '#B83255' },
  editSaveButtonDisabled: { backgroundColor: '#6A5969' },
  editSaveText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  toast: {
    position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 10,
    backgroundColor: 'rgba(253,250,246,0.95)', borderRadius: 12,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  toastText: { fontSize: 13, color: '#1A1A2E', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
});