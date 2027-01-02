import { useEffect, useState, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView,
  type ScrollViewInstance,
} from 'react-native';
import LoungeTopBar from '../../../../../components/lounge/LoungeTopBar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useLightStatusBarWhileFocused } from '../../../../../lib/statusBarTone';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { apiGet, apiPost, ApiError } from '../../../../../lib/api';
import { useGuest } from '../../../../../lib/useGuest';
import { spacing, radius, colors } from '../../../../../lib/theme';
import { confirmDeletePost } from '../../../../../components/lounge/deletePost';
import { editConfession, deleteConfession } from '../../../../../components/lounge/confessionActions';
import { apiErrorStatus } from '../../../../../components/lounge/deletePost';
import ConfessionSupportView from '../../../../../components/lounge/ConfessionSupportView';
import {
  parseSupport, refusalMessage, shareAgainText, type ConfessionSupport,
} from '../../../../../lib/confessions';
import { talkCode } from '../../../../../lib/confessionModel';
import { turnRepliesOff, useReplies } from '../../../../../lib/repliesSwitch';
import AdviceChoice from '../../../../../components/lounge/AdviceChoice';

type Prompt = {
  promptId: string;
  title: string;
  body: string;
  anonymous: boolean;
  submissionsOpen: boolean;
  closesAt: string | null;
  submissionCount: number;
  userHasSubmitted: boolean;
  userSubmission: string | null;
  // When they may share again, if the server says (one confession a day).
  nextPostAt?: string | null;
  // The member's own confession, for Edit / Delete (own, published, within
  // 30 minutes; server-decided).
  userSubmissionSk?: string | null;
  userSubmissionEditedAt?: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
};

// After a delete: no confession of theirs, so the submit box shows again.
const withoutOwnConfession = (p: Prompt, lowerCount: boolean): Prompt => ({
  ...p,
  userHasSubmitted: false,
  userSubmission: null,
  userSubmissionSk: null,
  userSubmissionEditedAt: null,
  canEdit: false,
  canDelete: false,
  submissionCount: lowerCount ? Math.max(0, p.submissionCount - 1) : p.submissionCount,
});

export default function MonthlySubmitScreen() {
  const router = useRouter();
  // Midnight page: light status-bar icons.
  useLightStatusBarWhileFocused();
  const { requireAccount } = useGuest();
  const insets = useSafeAreaInsets();
  const { promptId } = useLocalSearchParams<{ promptId: string }>();

  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  // "Just venting" unless they ask for advice. Only asked while replies are on.
  const repliesOn = useReplies().on === true;
  const [adviceWelcome, setAdviceWelcome] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  // Editing the member's own confession.
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // A refusal that came with support: shown instead of the page, over their text.
  const [support, setSupport] = useState<{ message: string | null; support: ConfessionSupport } | null>(null);
  const closeSupport = useCallback(() => setSupport(null), []);
  const openSupport = (message: string | null, s: ConfessionSupport) => {
    Keyboard.dismiss();
    setSupport({ message, support: s });
  };
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // While typing, the prompt's body makes room for the box; its title stays.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Messages sit under the box, which the keyboard may cover: close it, then
  // (once the prompt's body is back) bring them up.
  const hasMessage = !!(submitError || editError);
  useEffect(() => { if (hasMessage) Keyboard.dismiss(); }, [hasMessage]);
  useEffect(() => {
    if (!hasMessage || keyboardOpen) return;
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);
    return () => clearTimeout(t);
  }, [hasMessage, keyboardOpen]);

  const loadPrompt = useCallback(() => {
    if (!promptId) return Promise.resolve();
    return apiGet<{ prompt: Prompt }>(`/lounge/monthly/prompt?promptId=${promptId}`)
      .then((res) => setPrompt(res.prompt));
  }, [promptId]);

  useEffect(() => {
    if (!promptId) { setError('No prompt specified.'); setLoading(false); return; }
    loadPrompt()
      .catch(() => setError("Couldn't load this prompt."))
      .finally(() => setLoading(false));
  }, [promptId, loadPrompt]);

  // Deleted meanwhile (409): back to the submit box, say so, refresh.
  const handleGone = useCallback((message: string) => {
    setEditing(false);
    setPrompt((p) => (p ? withoutOwnConfession(p, false) : p));
    showToast(message);
    loadPrompt()?.catch(() => {});
  }, [showToast, loadPrompt]);

  const startEdit = () => {
    if (!prompt) return;
    setEditText(prompt.userSubmission ?? '');
    setEditError(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!prompt?.userSubmissionSk || !promptId || saving || !editText.trim()) return;
    if (requireAccount('submit', { source: 'monthly_submit' })) return;
    setSaving(true);
    setEditError(null);
    const result = await editConfession(promptId, prompt.userSubmissionSk, editText.trim());
    setSaving(false);
    if (result.kind === 'updated') {
      setPrompt((p) => (p ? { ...p, userSubmission: result.content, userSubmissionEditedAt: result.editedAt } : p));
      setEditing(false);
    } else if (result.kind === 'gone') {
      handleGone(result.message);
    } else if (result.kind === 'rejected' && result.support) {
      openSupport(result.message, result.support);
    } else {
      // Refused or an error (incl. 403 suspended): the original stays.
      setEditError(result.message);
    }
  };

  const handleDelete = () => {
    const sk = prompt?.userSubmissionSk;
    if (!sk || !promptId) return;
    if (requireAccount('submit', { source: 'monthly_submit' })) return;
    confirmDeletePost(async () => {
      const result = await deleteConfession(promptId, sk);
      if (!result.removed) { showToast(result.message); return; }
      if (result.deletedNow) {
        setPrompt((p) => (p ? withoutOwnConfession(p, true) : p));
        setText('');
        showToast(result.message);
      } else {
        handleGone(result.message);
      }
    });
  };

  const handleSubmit = async () => {
    if (submitting || !text.trim() || !promptId) return;
    if (requireAccount('submit', { source: 'monthly_submit' })) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiPost<{ result?: string; message?: string; support?: unknown }>('/lounge/monthly/submit', {
        promptId,
        content: text.trim(),
        // Confessions are always anonymous.
        anonymous: true,
        ...(repliesOn && { kind: adviceWelcome ? 'advice' : 'vent' }),
      });
      if (res?.result === 'rejected_minor') {
        // Screening refused it: nothing was posted. Their text is kept.
        const help = parseSupport(res.support);
        if (help) { openSupport(res.message ?? null, help); return; }
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setSubmitError(res.message ?? "Oh, we love a juicy confession, but let's reword that one and try again. 🩷");
        return;
      }
      setSubmitted(true);
    } catch (err) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      // The server's own words when it refused (e.g. already shared today).
      const refused = err instanceof ApiError ? refusalMessage(apiErrorStatus(err), err.body) : null;
      setSubmitError(refused ?? 'Something went wrong. Try again in a moment.');
      // The choice goes away; their text stays, to send again without it.
      if (err instanceof ApiError && talkCode(err.body) === 'REPLIES_OFF') turnRepliesOff(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color="#C4A882" />
        <Text style={styles.loadingText}>Setting the mood…</Text>
      </View>
    );
  }

  if (error || !prompt) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl }]}>
        <Text style={styles.errorText}>{error ?? "This prompt couldn't be found."}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.backLink}>
          <Text style={styles.backLinkText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (submitted) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl }]}>
        <Text style={styles.successTitle}>Confession received.</Text>
        <TouchableOpacity
          style={styles.doneButton}
          onPress={() => router.back()}
        >
          <Text style={styles.doneButtonText}>Done</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (support) {
    return <ConfessionSupportView message={support.message} support={support.support} onDone={closeSupport} />;
  }

  const ownSk = prompt.userHasSubmitted ? prompt.userSubmissionSk : null;
  const shareAgain = shareAgainText(prompt.nextPostAt);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {toast && (
        <View style={[styles.toast, { top: insets.top + spacing.sm }]} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      {/* Stays put while the page scrolls below it. */}
      <LoungeTopBar color={PAGE_BG}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.4}>{prompt.title}</Text>
      </LoungeTopBar>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, keyboardOpen && styles.typingContent]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!keyboardOpen && <Text style={styles.body}>{prompt.body}</Text>}

        {prompt.userHasSubmitted ? (
          // Already confessed: their confession, with Edit / Delete while allowed.
          editing ? (
            <>
              <TextInput
                value={editText}
                onChangeText={setEditText}
                multiline
                autoFocus
                placeholderTextColor="rgba(196,168,130,0.5)"
                style={[styles.input, keyboardOpen ? styles.typingInput : styles.restingInput]}
              />
              {editError && <Text style={styles.submitError} accessibilityLiveRegion="polite">{editError}</Text>}
            </>
          ) : (
            <>
              {shareAgain ? (
                <>
                  <Text style={styles.sharedTitle}>You've shared today's confession ✦</Text>
                  <Text style={styles.sharedWhen}>{shareAgain}</Text>
                </>
              ) : (
                <Text style={styles.ownLabel}>Your confession ✦</Text>
              )}
              <View style={styles.ownBox}>
                <Text style={styles.ownText}>{prompt.userSubmission}</Text>
                {!!prompt.userSubmissionEditedAt && <Text style={styles.ownEdited}>edited</Text>}
              </View>
              {!!ownSk && (prompt.canEdit === true || prompt.canDelete === true) && (
                <View style={styles.ownButtonRow}>
                  {prompt.canEdit === true && (
                    <TouchableOpacity style={styles.ownOutlineButton} onPress={startEdit}>
                      <Text style={styles.ownOutlineButtonText}>Edit</Text>
                    </TouchableOpacity>
                  )}
                  {prompt.canDelete === true && (
                    <TouchableOpacity style={styles.ownOutlineButton} onPress={handleDelete}>
                      <Text style={styles.ownOutlineButtonText}>Delete</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </>
          )
        ) : (
        <>
        {repliesOn && !keyboardOpen && <AdviceChoice adviceWelcome={adviceWelcome} onChange={setAdviceWelcome} />}
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder="Write your confession…"
          placeholderTextColor="rgba(196,168,130,0.5)"
          style={[styles.input, keyboardOpen ? styles.typingInput : styles.restingInput]}
        />

        {submitError && <Text style={styles.submitError} accessibilityLiveRegion="polite">{submitError}</Text>}
        </>
        )}
      </ScrollView>

      {/* Outside the ScrollView, so it stays above the keyboard and works on
          the first tap. */}
      {!prompt.userHasSubmitted ? (
        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.submitButton, (!text.trim() || submitting) && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={submitting || !text.trim()}
          >
            <Text style={styles.submitButtonText}>
              {submitting ? 'Submitting…' : 'Submit'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : editing && (
        <View style={[styles.footer, styles.ownButtonRow]}>
          <TouchableOpacity style={styles.ownOutlineButton} onPress={() => setEditing(false)} disabled={saving}>
            <Text style={styles.ownOutlineButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ownSaveButton, (saving || !editText.trim()) && styles.submitButtonDisabled]}
            onPress={saveEdit}
            disabled={saving || !editText.trim()}
          >
            <Text style={styles.submitButtonText}>{saving ? 'Saving…' : 'Save'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const PAGE_BG = '#1A1A2E';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PAGE_BG },
  scroll: { flex: 1 },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: PAGE_BG },
  scrollContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl },
  backButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(196,168,130,0.15)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { fontSize: 28, flex: 1, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', lineHeight: 34 },
  body: { fontSize: 14, fontFamily: 'Nunito_400Regular', color: 'rgba(253,250,246,0.6)', lineHeight: 22, marginBottom: spacing.md },
  input: {
    backgroundColor: 'rgba(253,250,246,0.07)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(196,168,130,0.3)',
    padding: spacing.md,
    fontSize: 16,
    color: '#FDFAF6',
    fontFamily: 'Nunito_400Regular_Italic',
    lineHeight: 24,
    minHeight: 160,
    textAlignVertical: 'top',
    marginBottom: spacing.lg,
  },
  // While typing: the page is exactly the space left above the keyboard, and
  // the box fills it, so its top can't slide under the title.
  typingContent: { flex: 1, paddingBottom: spacing.sm },
  typingInput: { flex: 1, minHeight: 0, marginBottom: 0 },
  // Otherwise it grows a little, then longer text scrolls inside it.
  restingInput: { maxHeight: 256 },
  // 8.7:1 on the page.
  submitError: { fontSize: 16, fontFamily: 'Nunito_400Regular', lineHeight: 24, color: '#F5A3BC', marginBottom: spacing.sm },
  submitButton: { borderRadius: 999, paddingVertical: 14, backgroundColor: '#B83255', alignItems: 'center' },
  submitButtonDisabled: { backgroundColor: '#6A5969' },
  submitButtonText: { fontSize: 15, fontFamily: 'Nunito_700Bold', color: '#fff' },
  loadingText: { fontSize: 14, fontFamily: 'Nunito_400Regular', color: '#C4A882', marginTop: spacing.sm },
  errorText: { fontSize: 14, fontFamily: 'Nunito_400Regular', color: 'rgba(253,250,246,0.6)', textAlign: 'center' },
  backLink: { marginTop: spacing.md },
  backLinkText: { fontSize: 14, fontFamily: 'Nunito_600SemiBold', color: '#C4A882', textDecorationLine: 'underline' },
  successTitle: { fontSize: 32, color: '#FDFAF6', fontFamily: 'Nunito_700Bold_Italic', textAlign: 'center', marginBottom: spacing.xl },
  doneButton: { borderRadius: 999, paddingHorizontal: 32, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  doneButtonText: { fontSize: 14, fontFamily: 'Nunito_700Bold', color: '#C4A882' },
  // The member's own confession (already submitted).
  sharedTitle: { fontSize: 16, lineHeight: 22, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
  sharedWhen: { fontSize: 15, lineHeight: 22, color: 'rgba(253,250,246,0.85)', fontFamily: 'Nunito_400Regular', marginBottom: spacing.md },
  ownLabel: { fontSize: 12, color: '#C4A882', fontFamily: 'Nunito_700Bold', letterSpacing: 1, marginBottom: spacing.sm },
  ownBox: { backgroundColor: 'rgba(253,250,246,0.07)', borderRadius: radius.md, padding: spacing.md, borderWidth: 0.5, borderColor: 'rgba(196,168,130,0.2)', marginBottom: spacing.lg },
  ownText: { fontSize: 15, fontFamily: 'Nunito_400Regular_Italic', color: 'rgba(253,250,246,0.85)', lineHeight: 22 },
  ownEdited: { fontSize: 11, fontFamily: 'Nunito_400Regular', color: 'rgba(253,250,246,0.4)', marginTop: spacing.sm },
  ownButtonRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  ownOutlineButton: { borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  ownOutlineButtonText: { fontSize: 14, fontFamily: 'Nunito_700Bold', color: '#C4A882' },
  ownSaveButton: { borderRadius: 999, paddingHorizontal: 28, paddingVertical: 12, backgroundColor: '#B83255', alignItems: 'center' },
  toast: {
    position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 10,
    backgroundColor: 'rgba(253,250,246,0.95)', borderRadius: 12,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  toastText: { fontSize: 13, color: '#1A1A2E', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
});