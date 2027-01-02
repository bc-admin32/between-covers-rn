import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { radius, spacing } from '../../lib/theme';

// Edits a confession or a reply in place. onSave resolves to an error to show
// (their text stays), or null when it's done.
export default function TalkEditor({ initial, maxLength, onSave, onCancel }: {
  initial: string; maxLength?: number; onSave: (text: string) => Promise<string | null>; onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const off = saving || !text.trim();
  const save = async () => {
    if (off) return;
    setSaving(true);
    setError(null);
    const message = await onSave(text.trim());
    setSaving(false);
    setError(message);
  };
  return (
    <View>
      <TextInput value={text} onChangeText={setText} maxLength={maxLength} multiline autoFocus style={styles.input} accessibilityLabel="Edit" />
      {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
      <View style={styles.row}>
        <TouchableOpacity style={[styles.button, styles.cancel]} onPress={onCancel} disabled={saving} accessibilityRole="button">
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.save, off && styles.off]} onPress={save} disabled={off} accessibilityRole="button">
          <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: 'rgba(253,250,246,0.07)', borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)',
    padding: 12, fontSize: 16, lineHeight: 23, color: '#FDFAF6', fontFamily: 'Nunito_400Regular',
    minHeight: 90, maxHeight: 220, textAlignVertical: 'top',
  },
  error: { fontSize: 15, lineHeight: 22, color: '#F5A3BC', fontFamily: 'Nunito_400Regular', marginTop: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm },
  button: { minHeight: 44, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 18 },
  cancel: { borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)' },
  cancelText: { fontSize: 15, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  save: { backgroundColor: '#B83255' },
  off: { backgroundColor: '#6A5969' },
  saveText: { fontSize: 15, color: '#FFFFFF', fontFamily: 'Nunito_700Bold' },
});
