import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { spacing } from '../../lib/theme';

// The Lounge's emoji picker, shared by Lounge threads and Between the Lines.
export const EMOJI_TRAY = ['❤️', '😂', '😭', '🔥', '👏', '✨', '😍', '💀', '🫶', '📚'];

// `style` is the tray's own box; each screen passes the one it needs.
export function EmojiTray({ onPick, style }: { onPick: (emoji: string) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.tray, style]}>
      {EMOJI_TRAY.map((emoji) => (
        <TouchableOpacity key={emoji} style={styles.button} onPress={() => onPick(emoji)} accessibilityRole="button">
          <Text style={styles.text}>{emoji}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  button: { minWidth: 36, minHeight: 36, borderRadius: 18, backgroundColor: '#FDFAF6', alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 18 },
});
