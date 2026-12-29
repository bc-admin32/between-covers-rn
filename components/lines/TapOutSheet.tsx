import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  chapterInSentence, chapterLabel, linesErrorKind, NOTE_MAX, TAP_OUT_REASONS, type LinesOn, type TapOutReason,
} from '../../lib/lines';
import { saveTapOut } from '../../lib/linesStore';
import { PR } from '../../lib/playroomPage';
import { apiErrorMessage } from '../lounge/deletePost';
import { CaretRight } from '../icons';
import { hasAcceptedTerms, TERMS_TITLE, TermsStep } from './CommunityTerms';
import { InlineError, LinesButton, LinesSheet, RadioRow, ui } from './LinesUI';

// Tapped Out: the chapter she stopped at, why, and a note if she likes. The
// server unlocks through that chapter and, if the book is in her library, marks
// it DNF.
export default function TapOutSheet({ visible, lines, onClose, onSaved }: {
  visible: boolean; lines: LinesOn; onClose: () => void; onSaved: () => void;
}) {
  // Until she picks one, the chapter her place is at.
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState<TapOutReason | null>(null);
  const [note, setNote] = useState('');
  const [step, setStep] = useState<'form' | 'chapter' | 'terms'>('form');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chapterId = picked ?? lines.progress?.chapterId ?? null;
  const label = chapterLabel(lines.chapters, chapterId);
  const inSentence = label ? chapterInSentence(label) : 'that chapter';

  const save = async (termsDone = false) => {
    if (!chapterId || !label || !reason || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (!termsDone && !(await hasAcceptedTerms())) {
        setStep('terms');
        return;
      }
      const refused = await saveTapOut(lines.book.workId, { chapterId, reason, note: note.trim() || null });
      if (refused) {
        setError(refused.message);
        return;
      }
      setPicked(null);
      setReason(null);
      setNote('');
      onSaved();
    } catch (err) {
      setError(linesErrorKind(err) === 'suspended'
        ? "Your access to community spaces is paused, so this can't be saved right now."
        : apiErrorMessage(err, "That didn't go through. Your answers are still here. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const close = () => { setStep('form'); onClose(); };

  if (step === 'terms') {
    return (
      <LinesSheet visible={visible} title={TERMS_TITLE} onClose={close}>
        <TermsStep onAccepted={() => { setStep('form'); save(true); }} />
      </LinesSheet>
    );
  }

  if (step === 'chapter') {
    return (
      <LinesSheet visible={visible} title="Where did you stop?" onClose={() => setStep('form')}>
        {lines.chapters.map((c) => (
          <RadioRow key={c.id} label={c.label} selected={c.id === chapterId} onPress={() => { setPicked(c.id); setStep('form'); }} />
        ))}
      </LinesSheet>
    );
  }

  return (
    <LinesSheet visible={visible} title="Tapped Out" subtitle="Not every book is for every reader." onClose={close} locked={saving}>
      <Text style={ui.label}>Where did you stop?</Text>
      <TouchableOpacity
        style={[ui.radioRow, styles.picker]}
        onPress={() => setStep('chapter')}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel={label ? `Where did you stop? ${label}` : 'Where did you stop? Choose a chapter'}
      >
        <Text style={[ui.radioLabel, styles.pickerText]}>{label ?? 'Choose a chapter'}</Text>
        <CaretRight size={16} color={PR.rose} weight="bold" />
      </TouchableOpacity>

      <Text style={ui.label}>What was it?</Text>
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {TAP_OUT_REASONS.map((r) => (
          <RadioRow key={r.value} label={r.label} selected={reason === r.value} onPress={() => setReason(r.value)} disabled={saving} />
        ))}
      </View>

      <Text style={ui.label}>Say more (optional)</Text>
      <TextInput
        style={ui.input}
        value={note}
        onChangeText={setNote}
        maxLength={NOTE_MAX}
        multiline
        editable={!saving}
        accessibilityLabel="Say more. Optional"
      />

      <Text style={ui.hint}>
        Readers who have reached {inSentence} will see your name, reason and note. This unlocks the notes
        up to {inSentence}, spoilers included. If the book is in your library, it's marked Did Not Finish. You
        can undo it any time.
      </Text>
      <InlineError text={error} />
      <LinesButton label="Tap out" onPress={() => save()} disabled={!label || !reason} busy={saving} />
    </LinesSheet>
  );
}

const styles = StyleSheet.create({
  picker: { justifyContent: 'space-between' },
  pickerText: { flex: 1 },
  reasons: { gap: 8 },
});
