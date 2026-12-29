import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { blockMember, deleteNote, hideNote, linesErrorKind, reportNote, type LinesNote } from '../../lib/lines';
import { PR } from '../../lib/playroomPage';
import { spacing } from '../../lib/theme';
import { deleteTapOutNote } from '../../lib/linesStore';
import { FORMER_MEMBER_ID } from '../lounge/formerMember';
import { InlineError, LinesButton, LinesSheet, RadioRow, ui } from './LinesUI';

// The ··· menu on a note, in the Lounge PostMenu's style. Your own: Edit
// (while the server allows it) and Delete. Someone else's: Report, Hide and
// Block. Iris's: Report only. Deleting your Tapped Out note picks the book
// back up.

const REPORT_REASONS = [
  { value: 'harassment', label: 'Harassment' },
  { value: 'hate_speech', label: 'Hate speech' },
  { value: 'spam', label: 'Spam' },
  { value: 'explicit_content', label: 'Explicit content' },
  { value: 'threats', label: 'Threats' },
  { value: 'other', label: 'Other' },
];
const REPORT_NOTE_MAX = 500;
// The menu has to finish closing before another sheet can open (iOS).
const AFTER_MENU_MS = 350;

type Item = { label: string; onPress: () => void; danger?: boolean };

export default function NoteMenu({ workId, note, onEdit, onRemove, onToast, onFail }: {
  workId: string;
  note: LinesNote;
  onEdit: (note: LinesNote) => void;
  onRemove: (isGone: (n: LinesNote) => boolean) => void;
  onToast: (message: string) => void;
  onFail: (err: unknown, fallback: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = note.displayName ?? 'this reader';

  const run = async (action: () => Promise<void>, isGone: (n: LinesNote) => boolean, done: string, failed: string) => {
    try {
      await action();
      onRemove(isGone);
      onToast(done);
    } catch (err) {
      onFail(err, failed);
    }
  };
  const isThis = (n: LinesNote) => n.noteId === note.noteId;

  const isTapOut = note.kind === 'tappedOut';
  const confirmDelete = () => Alert.alert('Delete this note?', isTapOut
    ? "This also picks the book back up. You'll no longer be tapped out."
    : "This can't be undone.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => run(() => (isTapOut ? deleteTapOutNote(workId, note) : deleteNote(workId, note)), isThis, isTapOut ? "Note deleted. You've picked the book back up." : 'Note deleted.', "Couldn't delete this note. Please try again."),
    },
  ]);

  const block = () => {
    const userId = note.userId;
    if (!userId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    run(() => blockMember(userId), (n) => n.userId === userId, `${name} has been blocked.`, "Couldn't block this member. Please try again.");
  };

  const items: Item[] = [];
  if (note.isOwn) {
    if (note.canEdit && !isTapOut) items.push({ label: 'Edit note', onPress: () => onEdit(note) });
    items.push({ label: 'Delete note', onPress: confirmDelete, danger: true });
  } else {
    items.push({ label: '🚩  Report note', onPress: () => setReportOpen(true) });
    if (note.kind !== 'iris') {
      items.push({
        label: '🙈  Hide note',
        onPress: () => run(() => hideNote(workId, note), isThis, 'Note hidden.', "Couldn't hide this note. Please try again."),
      });
      // Deleted members share one id, so blocking it would hide all of them.
      if (note.userId && note.userId !== FORMER_MEMBER_ID) items.push({ label: `🚫  Block ${name}`, onPress: block, danger: true });
    }
  }

  const report = async () => {
    if (!reason) return;
    setSending(true);
    setError(null);
    try {
      await reportNote(workId, note, reason, details.trim() || null);
      setReportOpen(false);
      setReason(null);
      setDetails('');
      onToast('Report submitted. Thank you.');
    } catch (err) {
      const kind = linesErrorKind(err);
      if (kind === 'suspended' || kind === 'locked' || kind === 'off' || kind === 'changed') {
        setReportOpen(false);
        onFail(err, "Couldn't send your report. Please try again.");
        return;
      }
      setError("Couldn't send your report. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => { Haptics.selectionAsync().catch(() => {}); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={note.isOwn ? 'Options for your note' : `Options for ${name}'s note`}
      >
        <Text style={styles.dots}>···</Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)} accessible={false}>
          <View style={styles.menu} accessibilityViewIsModal>
            {[...items, { label: 'Cancel', onPress: () => {} }].map((item: Item, i) => (
              <TouchableOpacity
                key={item.label}
                style={[styles.item, i > 0 && styles.itemLine]}
                onPress={() => { setOpen(false); setTimeout(item.onPress, AFTER_MENU_MS); }}
                accessibilityRole="button"
              >
                <Text style={[styles.itemText, item.danger && styles.itemDanger]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>

      <LinesSheet
        visible={reportOpen}
        title="Report note"
        subtitle="What's the issue with this note?"
        onClose={() => setReportOpen(false)}
        locked={sending}
      >
        {REPORT_REASONS.map((r) => (
          <RadioRow key={r.value} label={r.label} selected={reason === r.value} onPress={() => setReason(r.value)} />
        ))}
        <Text style={ui.label}>Anything to add? (optional)</Text>
        <TextInput
          style={ui.input}
          value={details}
          onChangeText={setDetails}
          maxLength={REPORT_NOTE_MAX}
          multiline
          accessibilityLabel="Anything to add? Optional"
        />
        <InlineError text={error} />
        <LinesButton label="Submit report" onPress={report} disabled={!reason} busy={sending} />
      </LinesSheet>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dots: { fontSize: 15, color: PR.body, letterSpacing: 1.5 },
  overlay: { flex: 1, backgroundColor: PR.overlay, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  menu: { backgroundColor: PR.card, borderRadius: 14, minWidth: 250, maxWidth: '100%', overflow: 'hidden' },
  item: { paddingHorizontal: spacing.lg, paddingVertical: 15 },
  itemLine: { borderTopWidth: 1, borderTopColor: PR.cardBorder },
  itemText: { fontSize: 15, color: PR.heading, fontFamily: 'Nunito_600SemiBold' },
  itemDanger: { color: PR.rose },
});
