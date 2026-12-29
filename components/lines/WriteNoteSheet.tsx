import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { chapterInSentence, editNote, FINAL_WORD_ID, linesErrorKind, NOTE_MAX, publishNote, type LinesNote } from '../../lib/lines';
import { PR } from '../../lib/playroomPage';
import { radius, spacing } from '../../lib/theme';
import { apiErrorMessage } from '../lounge/deletePost';
import { EmojiTray } from '../lounge/EmojiTray';
import { hasAcceptedTerms, TERMS_TITLE, TermsStep } from './CommunityTerms';
import { InlineError, LinesButton, LinesSheet, RadioRow, ui } from './LinesUI';

const TRY_AGAIN = "That didn't go through. What you wrote is still here. Please try again.";

function errorText(err: unknown, isFinal: boolean): string {
  switch (linesErrorKind(err)) {
    case 'suspended': return "Your access to community spaces is paused, so this can't be saved right now.";
    case 'locked': return isFinal
      ? 'The Final Word is locked again. Finish the book to unlock.'
      : 'This chapter is locked again. Move your place forward to write here.';
    case 'off': return "Between the Lines isn't open for this book right now. What you wrote is still here.";
    case 'changed': return 'This note changed a moment ago. Close this, pull down to refresh, then try again.';
    case 'signedOut': return 'Please sign in again to save this.';
    default: return apiErrorMessage(err, TRY_AGAIN);
  }
}

// Write a note, or change one (`editing`). What she typed stays until it's
// saved: closing the sheet, a refusal or a failed save never clears it.
export default function WriteNoteSheet({ visible, workId, chapterId, chapterLabel, editing, startPrivate = false, onClose, onSaved }: {
  visible: boolean;
  workId: string;
  chapterId: string;
  chapterLabel: string;
  editing?: LinesNote;
  startPrivate?: boolean;
  onClose: () => void;
  onSaved: (note: LinesNote) => void;
}) {
  const isFinal = chapterId === FINAL_WORD_ID;
  const [body, setBody] = useState(editing?.body ?? '');
  const [isPrivate, setIsPrivate] = useState(editing ? editing.kind === 'private' : startPrivate);
  const [step, setStep] = useState<'write' | 'terms'>('write');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opened from the Mine tab: private to start with. A draft keeps her choice.
  useEffect(() => {
    if (visible && !editing && !body) setIsPrivate(startPrivate);
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const save = async (termsDone = false) => {
    const text = body.trim();
    if (!text || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (!isPrivate && !termsDone && !(await hasAcceptedTerms())) {
        setStep('terms');
        return;
      }
      const res = editing
        ? await editNote(workId, editing, text)
        : await publishNote(workId, chapterId, text, isPrivate);
      if (res.kind === 'rejected') {
        setError(res.message);
        return;
      }
      setBody('');
      onSaved(res.note);
    } catch (err) {
      setError(errorText(err, isFinal));
    } finally {
      setSaving(false);
    }
  };

  const close = () => { setStep('write'); onClose(); };

  if (step === 'terms') {
    return (
      <LinesSheet visible={visible} title={TERMS_TITLE} onClose={close}>
        <TermsStep onAccepted={() => { setStep('write'); save(true); }} />
      </LinesSheet>
    );
  }

  return (
    <LinesSheet visible={visible} title={editing ? 'Edit note' : 'Write a note'} subtitle={chapterLabel} onClose={close} locked={saving}>
      <TextInput
        style={ui.input}
        value={body}
        onChangeText={setBody}
        maxLength={NOTE_MAX}
        multiline
        editable={!saving}
        placeholder={isFinal ? 'What did this book do to you?' : 'What did this chapter do to you?'}
        placeholderTextColor={PR.body}
        accessibilityLabel={`Your note on ${chapterInSentence(chapterLabel)}`}
      />
      <Text style={styles.count} accessibilityLabel={`${body.length} of ${NOTE_MAX} characters`}>{body.length}/{NOTE_MAX}</Text>
      <EmojiTray
        style={styles.tray}
        onPick={(emoji) => { if (!saving) setBody((prev) => (prev.length + emoji.length <= NOTE_MAX ? prev + emoji : prev)); }}
      />
      {editing ? null : (
        <View style={styles.who} accessibilityRole="radiogroup">
          <RadioRow
            label="Everyone"
            detail={isFinal ? 'Readers who have finished the book' : `Readers who have reached ${chapterInSentence(chapterLabel)}`}
            selected={!isPrivate}
            onPress={() => setIsPrivate(false)}
            disabled={saving}
          />
          <RadioRow label="Just me" detail="A private note only you can see" selected={isPrivate} onPress={() => setIsPrivate(true)} disabled={saving} />
        </View>
      )}
      {!isPrivate && !isFinal && <Text style={ui.hint}>Please keep it to this chapter and earlier. No spoilers for what comes next.</Text>}
      <InlineError text={error} />
      <LinesButton
        label={editing ? 'Save changes' : isPrivate ? 'Save private note' : 'Share note'}
        onPress={() => save()}
        disabled={!body.trim()}
        busy={saving}
      />
    </LinesSheet>
  );
}

const styles = StyleSheet.create({
  count: { fontSize: 12, color: PR.body, fontFamily: 'Nunito_600SemiBold', textAlign: 'right' },
  tray: { padding: spacing.sm, borderRadius: radius.md, backgroundColor: PR.pageBg },
  who: { gap: spacing.sm },
});
