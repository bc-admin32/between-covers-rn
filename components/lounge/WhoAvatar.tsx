import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { OptimizedImage } from '../OptimizedImage';
import type { Who } from '../../lib/confessionModel';
import AnonymousAvatar from './AnonymousAvatar';
import { CIRCLE, characterXml } from './characterArt';

// The picture beside a name under a confession: the mask for whoever
// confessed, a character, or the member's own photo or initial. Hidden from
// screen readers: the name beside it says the same.
export default function WhoAvatar({ who, size }: { who: Who; size: number }) {
  const xml = useMemo(() => (who.characterKey ? characterXml(who.characterKey) : null), [who.characterKey]);
  if (who.type === 'op') return <AnonymousAvatar size={size} />;

  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      style={[styles.circle, round, who.type === 'member' && styles.named]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {xml ? (
        <SvgXml xml={xml} width={size} height={size} />
      ) : who.avatarUrl ? (
        <OptimizedImage uri={who.avatarUrl} style={round} />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.44 }]} allowFontScaling={false}>{who.label.charAt(0).toUpperCase()}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: CIRCLE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  named: { backgroundColor: '#F5DDE3' },
  initial: { color: '#B83255', fontFamily: 'Nunito_700Bold' },
});
