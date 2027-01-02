import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { OptimizedImage } from '../OptimizedImage';
import type { Who } from '../../lib/confessionReplies';
import AnonymousAvatar from './AnonymousAvatar';
import { CIRCLE, characterXml } from './characterArt';

// The picture beside a name under a confession: the mask for whoever
// confessed, a character, or the member's own photo or initial. Hidden from
// screen readers: the name beside it says the same.
export default function WhoAvatar({ who, size }: { who: Who; size: number }) {
  const character = who.kind === 'character' ? who.character : null;
  const xml = useMemo(() => (character ? characterXml(character) : null), [character]);
  if (who.kind === 'poster') return <AnonymousAvatar size={size} />;

  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      style={[styles.circle, round, who.kind === 'name' && styles.named]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {xml ? (
        <SvgXml xml={xml} width={size} height={size} />
      ) : who.kind === 'name' && (who.photoUrl ? (
        <OptimizedImage uri={who.photoUrl} style={round} />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.44 }]} allowFontScaling={false}>{who.name.charAt(0).toUpperCase()}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: CIRCLE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  named: { backgroundColor: '#F5DDE3' },
  initial: { color: '#B83255', fontFamily: 'Nunito_700Bold' },
});
