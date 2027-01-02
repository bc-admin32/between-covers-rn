import { useWindowDimensions, View } from 'react-native';
import { ArrowUUpLeft } from '../icons';

const GOLD = '#C4A882';

// The arrow before a quoted reply and "Replying to …". An icon, because
// iPhones draw the ↩ character as a blue emoji. Sits on the first line of the
// text beside it and grows with the phone's text size.
export default function ReplyArrow({ size, lineHeight }: { size: number; lineHeight: number }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View
      style={{ height: lineHeight * fontScale, justifyContent: 'center' }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ArrowUUpLeft size={size * fontScale} color={GOLD} weight="bold" />
    </View>
  );
}
