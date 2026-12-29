import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { useLines } from '../../lib/linesStore';
import { PR } from '../../lib/playroomPage';
import { CaretRight } from '../icons';

export const LINES_TAGLINE = 'Every chapter has a conversation.';

// `open` opens Between the Lines, or is null: every way in shows nothing unless
// the server says the feature is on for this book. `checking`: no answer yet.
export function useOpenLines(workId: string): { open: (() => void) | null; checking: boolean } {
  const router = useRouter();
  const { lines, error } = useLines(workId);
  return {
    open: !error && lines?.enabled ? () => router.push(`/lines?workId=${encodeURIComponent(workId)}` as any) : null,
    checking: !error && !lines,
  };
}

// The way in, on the classic Lounge's Community Read card and the Book of the Month's page.
export default function LinesEntryRow({ workId, style }: { workId: string; style?: StyleProp<ViewStyle> }) {
  const { open } = useOpenLines(workId);
  if (!open) return null;
  return (
    <TouchableOpacity
      style={[styles.row, style]}
      activeOpacity={0.85}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`Between the Lines. ${LINES_TAGLINE}`}
    >
      <View style={styles.text}>
        <Text style={styles.title}>Between the Lines</Text>
        <Text style={styles.sub}>{LINES_TAGLINE}</Text>
      </View>
      <CaretRight size={16} color={PR.rose} weight="bold" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.card },
  text: { flex: 1 },
  title: { fontSize: 19, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic' },
  sub: { fontSize: 13, color: PR.body, fontFamily: 'Nunito_600SemiBold', marginTop: 1 },
});
