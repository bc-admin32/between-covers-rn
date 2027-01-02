import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { radius, spacing } from '../../lib/theme';

// "Just venting" or "Advice welcome", above the confession box.
export default function AdviceChoice({ adviceWelcome, onChange }: {
  adviceWelcome: boolean; onChange: (adviceWelcome: boolean) => void;
}) {
  const option = (value: boolean, title: string, detail: string) => {
    const on = adviceWelcome === value;
    return (
      <TouchableOpacity
        style={[styles.option, on && styles.optionOn]}
        onPress={() => onChange(value)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${title}. ${detail}`}
      >
        <Text style={[styles.title, on && styles.titleOn]}>{title}</Text>
        <Text style={[styles.detail, on && styles.titleOn]}>{detail}</Text>
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {option(false, 'Just venting', 'Reactions only')}
      {option(true, 'Advice welcome', 'Reactions and replies')}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  option: { flex: 1, minHeight: 56, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingHorizontal: 12, paddingVertical: spacing.sm },
  optionOn: { backgroundColor: '#C4A882', borderColor: '#C4A882' },
  title: { fontSize: 15, lineHeight: 20, color: '#FDFAF6', fontFamily: 'Nunito_700Bold' },
  detail: { fontSize: 13, lineHeight: 18, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  titleOn: { color: '#1A1A2E' },
});
