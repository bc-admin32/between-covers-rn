import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import FloatingBackButton from '../FloatingBackButton';
import { spacing } from '../../lib/theme';

// The Lounge's slim top bar: the back button, then the screen's label or title.
// Render it ABOVE the ScrollView, inside the screen's safe-area padding, so the
// page scrolls below it and never under the button. `color` is the page's own
// background, always solid.
type BackProps = Pick<ComponentProps<typeof FloatingBackButton>, 'tone' | 'onPress' | 'fallbackHref'>;

export default function LoungeTopBar({ color, children, ...back }: BackProps & { color: string; children?: ReactNode }) {
  return (
    <View style={[styles.bar, { backgroundColor: color }]}>
      <FloatingBackButton fallbackHref="/(tabs)/lounge" {...back} style={styles.back} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 0,
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
  },
  // In the bar's row, where the floating button sat at the left edge.
  back: { position: 'relative', top: 0, left: 0, flexShrink: 0 },
});
