import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

// Where an anonymous post's photo or initials would be: a masquerade mask, the
// same for every post and every viewer, the writer included. It takes only a
// size, so nothing about the writer can reach it.
const CIRCLE = '#C4A882';
const MASK = '#000000';

// Outline, then the two eye holes (cut out by evenodd).
const MASK_PATH =
  'M0 0C5 4 10 4.5 15 4C19.5 3.5 22 5 24 8C26 5 28.5 3.5 33 4C38 4.5 43 4 48 0C48.5 10 46.5 18 42 23C38 27.5 32 28 29 24C27.3 21.5 26.3 19 24 19C21.7 19 20.7 21.5 19 24C16 28 10 27.5 6 23C1.5 18 -0.5 10 0 0Z'
  + 'M7 11C10.5 7.2 18 8.6 20.7 15C16.2 19.8 9 18.4 7 11Z'
  + 'M41 11C37.5 7.2 30 8.6 27.3 15C31.8 19.8 39 18.4 41 11Z';

export default function AnonymousAvatar({ size }: { size: number }) {
  const width = size * 0.76;
  return (
    // Hidden from screen readers: the name beside it already says "Anonymous".
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: CIRCLE, alignItems: 'center', justifyContent: 'center' }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={width * (28 / 48)} viewBox="0 0 48 28">
        <Path d={MASK_PATH} fill={MASK} fillRule="evenodd" />
      </Svg>
    </View>
  );
}
