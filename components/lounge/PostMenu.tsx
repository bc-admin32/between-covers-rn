import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Modal, StyleSheet, Pressable, KeyboardAvoidingView, ScrollView, Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { apiPost } from '../../lib/api';
import { hidePost, type HideResult } from './deletePost';
import { FORMER_MEMBER_ID } from './formerMember';
import { useGuest } from '../../lib/useGuest';
import { spacing, radius } from '../../lib/theme';

const REPORT_REASONS = [
  { value: 'harassment', label: 'Harassment' },
  { value: 'hate_speech', label: 'Hate speech' },
  { value: 'spam', label: 'Spam' },
  { value: 'explicit_content', label: 'Explicit content' },
  { value: 'threats', label: 'Threats' },
  { value: 'other', label: 'Other' },
];

type PostMenuProps = {
  threadId: string;
  replyId: string;
  // null on anonymous posts: Report goes by replyId and Block isn't offered.
  targetUserId: string | null;
  displayName: string;
  isOwn: boolean;
  // Hide needs the reply's sk; offered on any post that isn't yours,
  // anonymous included. onHidden removes it from the list.
  sk?: string | null;
  onHidden?: (replyId: string) => void;
  // Hides it with another call (confession replies); sk isn't needed then.
  onHide?: () => Promise<HideResult>;
  // Sends the report with another call (confessions), with a note if they write
  // one. What went wrong shows on the sheet, which keeps what they chose.
  onReport?: (reason: string, note: string) => Promise<{ ok: boolean; message: string }>;
  onBlocked: (userId: string) => void;
  onToast: (msg: string) => void;
};

export default function PostMenu({
  threadId, replyId, targetUserId, displayName, isOwn, sk, onHidden, onHide, onReport, onBlocked, onToast,
}: PostMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const { requireAccount } = useGuest();

  if (isOwn) return null;

  const handleReport = async () => {
    if (!selectedReason || submitting) return;
    setSubmitting(true);
    if (onReport) {
      setReportError(null);
      const result = await onReport(selectedReason, note.trim());
      setSubmitting(false);
      if (!result.ok) { setReportError(result.message); return; }
      setReportOpen(false);
      setSelectedReason(null);
      setNote('');
      onToast(result.message);
      return;
    }
    try {
      await apiPost('/lounge/report-post', {
        threadId,
        replyId,
        reportedUserId: targetUserId,
        reason: selectedReason,
      });
      setReportOpen(false);
      setSelectedReason(null);
      onToast('Report submitted. Thank you.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[PostMenu] report error:', e);
      onToast(`Report failed: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const canHide = (!!sk || !!onHide) && !!onHidden;
  // Deleted members share one id, so blocking it would hide all of their posts.
  const canBlock = !!targetUserId && targetUserId !== FORMER_MEMBER_ID;
  const handleHide = async () => {
    setMenuOpen(false);
    if (!onHidden) return;
    const result = onHide ? await onHide() : sk ? await hidePost(threadId, replyId, sk) : null;
    if (!result) return;
    if (result.hidden) onHidden(replyId);
    onToast(result.message);
  };

  const handleBlock = async () => {
    setMenuOpen(false);
    if (!targetUserId || !canBlock) return;
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    try {
      await apiPost('/lounge/block-user', { blockedUserId: targetUserId, action: 'block' });
      onBlocked(targetUserId);
      onToast(`${displayName} has been blocked.`);
    } catch {
      onToast('Could not block user. Try again.');
    }
  };

  const closeReport = () => {
    setReportOpen(false);
    setSelectedReason(null);
    setNote('');
    setReportError(null);
  };
  const sheet = (
    <>
      <View style={styles.handle} />
      <Text style={styles.sheetTitle}>Report Post</Text>
      <Text style={styles.sheetSub}>What's the issue with this post?</Text>
      {REPORT_REASONS.map((r) => (
        <TouchableOpacity
          key={r.value}
          style={[styles.reasonRow, selectedReason === r.value && styles.reasonRowActive]}
          onPress={() => setSelectedReason(r.value)}
        >
          <View style={[styles.radio, selectedReason === r.value && styles.radioActive]}>
            {selectedReason === r.value && <View style={styles.radioDot} />}
          </View>
          <Text style={styles.reasonText}>{r.label}</Text>
        </TouchableOpacity>
      ))}
      {onReport && (
        <TextInput
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={500}
          placeholder="Anything else we should know? (optional)"
          placeholderTextColor="#7A6A56"
          style={styles.note}
        />
      )}
      {reportError && <Text style={styles.reportError} accessibilityLiveRegion="polite">{reportError}</Text>}
      <TouchableOpacity
        style={[styles.submitBtn, (!selectedReason || submitting) && styles.submitBtnDisabled]}
        onPress={handleReport}
        disabled={!selectedReason || submitting}
      >
        <Text style={styles.submitBtnText}>{submitting ? 'Submitting…' : 'Submit Report'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={closeReport}>
        <Text style={styles.cancelText}>Cancel</Text>
      </TouchableOpacity>
    </>
  );

  return (
    <>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => {
          // Every menu action (report, hide, block) needs an account.
          if (requireAccount('report', { source: 'lounge_report' })) return;
          Haptics.selectionAsync();
          setMenuOpen(true);
        }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.triggerText}>···</Text>
      </TouchableOpacity>

      {/* Contextual action menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuOverlay} onPress={() => setMenuOpen(false)}>
          <View style={styles.menu}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { setMenuOpen(false); setReportOpen(true); }}
            >
              <Text style={styles.menuItemText}>🚩  Report post</Text>
            </TouchableOpacity>
            {canHide && (
              <>
                <View style={styles.menuSep} />
                <TouchableOpacity style={styles.menuItem} onPress={handleHide}>
                  <Text style={styles.menuItemText}>🙈  Hide post</Text>
                </TouchableOpacity>
              </>
            )}
            {/* Never on anonymous posts (no userId to block) or former members'. */}
            {canBlock && (
              <>
                <View style={styles.menuSep} />
                <TouchableOpacity style={styles.menuItem} onPress={handleBlock}>
                  <Text style={[styles.menuItemText, { color: '#B83255' }]}>🚫  Block {displayName}</Text>
                </TouchableOpacity>
              </>
            )}
            <View style={styles.menuSep} />
            <TouchableOpacity style={styles.menuItem} onPress={() => setMenuOpen(false)}>
              <Text style={[styles.menuItemText, { color: '#B09A7E' }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      {/* Report reason bottom sheet */}
      <Modal visible={reportOpen} transparent animationType="slide" onRequestClose={() => setReportOpen(false)}>
        {onReport ? (
          // It has a box to type in, so it makes room for the keyboard.
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <Pressable style={styles.sheetOverlay} onPress={() => setReportOpen(false)}>
              <Pressable style={[styles.sheet, styles.sheetTall]} onPress={() => {}}>
                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{sheet}</ScrollView>
              </Pressable>
            </Pressable>
          </KeyboardAvoidingView>
        ) : (
          <Pressable style={styles.sheetOverlay} onPress={() => setReportOpen(false)}>
            <Pressable style={styles.sheet} onPress={() => {}}>{sheet}</Pressable>
          </Pressable>
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { paddingHorizontal: 6, paddingVertical: 2 },
  triggerText: { fontSize: 13, color: '#B09A7E', letterSpacing: 1.5 },
  menuOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center', alignItems: 'center',
  },
  menu: {
    backgroundColor: '#FDFAF6', borderRadius: 14, width: 240, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15, shadowRadius: 12, elevation: 8,
  },
  menuItem: { paddingHorizontal: spacing.lg, paddingVertical: 14 },
  menuItemText: { fontSize: 15, color: '#3A2C28', fontFamily: 'Nunito_600SemiBold' },
  menuSep: { height: 1, backgroundColor: '#EDE8DF' },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FDFAF6', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: spacing.lg, paddingBottom: 40,
  },
  fill: { flex: 1 },
  sheetTall: { maxHeight: '92%' },
  note: {
    minHeight: 72, maxHeight: 120, borderWidth: 1, borderColor: '#DDD5C4', borderRadius: radius.md, marginTop: spacing.sm,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, lineHeight: 21, color: '#3A2C28',
    fontFamily: 'Nunito_400Regular', textAlignVertical: 'top',
  },
  reportError: { fontSize: 15, lineHeight: 21, color: '#B83255', fontFamily: 'Nunito_600SemiBold', marginTop: spacing.sm },
  handle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: '#DDD5C4',
    alignSelf: 'center', marginBottom: spacing.lg,
  },
  sheetTitle: { fontSize: 18, color: '#1A1A2E', fontFamily: 'Nunito_700Bold', marginBottom: 4 },
  sheetSub: { fontSize: 13, color: '#B09A7E', fontFamily: 'Nunito_400Regular', marginBottom: spacing.md },
  reasonRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: 10, paddingHorizontal: spacing.sm,
    borderRadius: radius.sm, marginBottom: 2,
  },
  reasonRowActive: { backgroundColor: 'rgba(184,50,85,0.06)' },
  radio: {
    width: 18, height: 18, borderRadius: 9, borderWidth: 1.5,
    borderColor: '#B83255', alignItems: 'center', justifyContent: 'center',
  },
  radioActive: { backgroundColor: '#B83255', borderColor: '#B83255' },
  radioDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#fff' },
  reasonText: { fontSize: 14, color: '#3A2C28', fontFamily: 'Nunito_400Regular' },
  submitBtn: {
    backgroundColor: '#B83255', borderRadius: 999, paddingVertical: 12,
    alignItems: 'center', marginTop: spacing.md, marginBottom: spacing.sm,
  },
  submitBtnDisabled: { backgroundColor: '#DDD5C4' },
  submitBtnText: { fontSize: 14, color: '#fff', fontFamily: 'Nunito_700Bold' },
  cancelText: {
    textAlign: 'center', fontSize: 13, color: '#B09A7E',
    fontFamily: 'Nunito_400Regular', paddingVertical: spacing.sm,
  },
});
