import { useState } from 'react';
import { ActivityIndicator, Alert, Text } from 'react-native';
import { asksBeforeJump, chapterInSentence, chaptersAhead, type LinesChapter, type LinesOn } from '../../lib/lines';
import { savePlace } from '../../lib/linesStore';
import { PR } from '../../lib/playroomPage';
import { InlineError, LinesSheet, RadioRow, ui } from './LinesUI';

// Asks before a jump of more than three chapters (it unlocks spoilers), else
// goes straight on.
export function confirmJump(chapters: LinesChapter[], target: LinesChapter, go: () => void): void {
  if (!asksBeforeJump(chapters, target.id)) { go(); return; }
  const name = chapterInSentence(target.label);
  Alert.alert(
    `Jump ahead to ${name}?`,
    `This unlocks ${chaptersAhead(chapters, target.id)} more chapters. Their notes will have spoilers for everything up to ${name}.`,
    [{ text: 'Not yet', style: 'cancel' }, { text: 'Unlock them', onPress: go }],
  );
}

// Pick the last chapter she finished: forward unlocks, back locks again.
export default function PlaceSheet({ visible, lines, onClose, onSaved }: {
  visible: boolean; lines: LinesOn; onClose: () => void; onSaved: (chapterId: string | null) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const placeId = lines.progress?.chapterId ?? null;

  const save = async (chapterId: string | null) => {
    setSaving(true);
    setError(null);
    try {
      await savePlace(lines.book.workId, chapterId);
      onSaved(chapterId);
    } catch {
      setError("Couldn't save your place. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <LinesSheet
      visible={visible}
      title="Where are you?"
      subtitle="Pick the last chapter you finished."
      onClose={() => { setError(null); onClose(); }}
      locked={saving}
    >
      <Text style={ui.hint}>Everything up to it unlocks. Moving back locks later chapters again.</Text>
      <InlineError text={error} />
      {saving && <ActivityIndicator color={PR.rose} accessibilityLabel="Saving your place" />}
      <RadioRow label="I haven't finished a chapter yet" selected={placeId === null} onPress={() => save(null)} disabled={saving} />
      {lines.chapters.map((c) => (
        <RadioRow
          key={c.id}
          label={c.label}
          selected={c.id === placeId}
          onPress={() => confirmJump(lines.chapters, c, () => save(c.id))}
          disabled={saving}
        />
      ))}
    </LinesSheet>
  );
}
