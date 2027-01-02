import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { spacing } from '../../lib/theme';
import type { TalkReaction } from '../../lib/confessionModel';
import { EmojiTray } from './EmojiTray';

// Reactions and the React button, then `after`. Without onReact they're only
// shown.
export default function TalkReactions({ reactions, onReact, after }: {
  reactions: TalkReaction[]; onReact?: (emoji: string) => void; after?: ReactNode;
}) {
  const [tray, setTray] = useState(false);
  if (!reactions.length && !onReact && !after) return null;
  const pick = (emoji: string) => { setTray(false); onReact?.(emoji); };
  return (
    <>
      <View style={styles.row}>
        {reactions.map((r) => (
          <TouchableOpacity
            key={r.emoji}
            style={[styles.pill, r.reactedByMe && styles.mine]}
            onPress={() => pick(r.emoji)}
            disabled={!onReact}
            accessibilityRole={onReact ? 'button' : 'text'}
            accessibilityLabel={`${r.emoji} ${r.count}`}
            accessibilityState={onReact ? { selected: r.reactedByMe } : undefined}
          >
            <Text style={styles.pillText}>{r.emoji} {r.count}</Text>
          </TouchableOpacity>
        ))}
        {onReact && (
          <TouchableOpacity
            style={[styles.pill, styles.react]}
            onPress={() => setTray((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: tray }}
          >
            <Text style={styles.reactText}>React</Text>
          </TouchableOpacity>
        )}
        {after}
      </View>
      {tray && <EmojiTray onPick={pick} style={styles.tray} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  pill: { minHeight: 34, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'transparent' },
  mine: { backgroundColor: 'rgba(184,50,85,0.35)', borderColor: '#F5A3BC' },
  pillText: { fontSize: 14, color: '#FDFAF6', fontFamily: 'Nunito_600SemiBold' },
  react: { backgroundColor: 'transparent', borderColor: 'rgba(196,168,130,0.5)' },
  reactText: { fontSize: 14, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  tray: { marginTop: spacing.sm },
});
