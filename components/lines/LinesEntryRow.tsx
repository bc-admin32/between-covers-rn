import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { useLines } from '../../lib/linesStore';
import { PR } from '../../lib/playroomPage';
import { CaretRight } from '../icons';

export const LINES_TAGLINE = 'Every chapter has a conversation.';

// Opens Between the Lines, or null: every way in shows nothing unless the
// server says the feature is on for this book.
function useOpenLines(workId: string): (() => void) | null {
  const router = useRouter();
  const { lines, error } = useLines(workId);
  if (error || !lines?.enabled) return null;
  return () => router.push(`/lines?workId=${encodeURIComponent(workId)}` as any);
}

// The link under "Join the discussion" on Pillow Talk's top card.
export function LinesEntryLink({ workId, style }: { workId: string; style?: StyleProp<ViewStyle> }) {
  const open = useOpenLines(workId);
  if (!open) return null;
  return (
    <TouchableOpacity
      style={[styles.link, style]}
      activeOpacity={0.85}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`Between the Lines. ${LINES_TAGLINE}`}
    >
      <Text style={styles.linkText}>Between the Lines →</Text>
    </TouchableOpacity>
  );
}

// The way in, on the Community Read card and the Book of the Month's page.
export default function LinesEntryRow({ workId, style }: { workId: string; style?: StyleProp<ViewStyle> }) {
  const open = useOpenLines(workId);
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
  link: { minHeight: 46, justifyContent: 'center', paddingVertical: 10 },
  linkText: { fontSize: 14, color: PR.rose, fontFamily: 'Nunito_700Bold' },
  text: { flex: 1 },
  title: { fontSize: 19, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic' },
  sub: { fontSize: 13, color: PR.body, fontFamily: 'Nunito_600SemiBold', marginTop: 1 },
});
