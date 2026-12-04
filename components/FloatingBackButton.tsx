import { useCallback, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaretLeft } from './icons';
import { spacing } from '../lib/theme';
import { CARD_BORDER, CHAMPAGNE } from './playroom/playroomStyle';

// A small round back button pinned to the top-left, over the content, so it
// stays on screen while a long page scrolls. Render it once per screen,
// OUTSIDE the ScrollView (after it, so it draws on top).
//
// Tones (both readable over dark headers and light pages):
//   playroom — plum disc, champagne caret: sits exactly where the PlayRoom
//              header's own back button was (RoomHeader keeps an empty spot).
//   classic  — navy tint, white caret: over photos and light pages.
//
// Back goes to the previous screen; with nothing to go back to (opened from a
// notification or a link) it goes to fallbackHref instead.
export default function FloatingBackButton({
  tone = 'classic',
  fallbackHref = '/(tabs)/home',
  onPress,
  offsetTop = spacing.sm,
  anchor,
  style,
}: {
  tone?: 'playroom' | 'classic';
  fallbackHref?: string;
  // Replaces the default back behaviour (e.g. Pillow Talk → the PlayRoom tab).
  onPress?: () => void;
  // Distance below the safe area. 8 matches the PlayRoom header's button.
  offsetTop?: number;
  // From useFloatingBackAnchor(): pins the button where the header's
  // FloatingBackSpot sits at the top of the page (overrides offsetTop).
  anchor?: FloatingBackAnchor;
  style?: StyleProp<ViewStyle>;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const goBack = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace(fallbackHref as any)));
  const playroom = tone === 'playroom';
  const top = anchor?.top ?? insets.top + offsetTop;

  return (
    <TouchableOpacity
      style={[styles.button, playroom ? styles.playroom : styles.classic, { top }, style]}
      onPress={goBack}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Back"
    >
      <CaretLeft size={20} color={playroom ? CHAMPAGNE : '#FFFFFF'} weight="bold" />
    </TouchableOpacity>
  );
}

// Same size as RoomHeader's round buttons (roomHeaderButton).
export const FLOATING_BACK_SIZE = 36;

// For headers whose height depends on the title (large fonts, Dynamic Type):
// the header keeps an empty FloatingBackSpot where its back button was, and
// the floating button is pinned to that spot's height on the screen as first
// laid out (scroll at the top), so at rest nothing looks moved. Only the first
// measurement counts, so a later re-layout while scrolled can't move it.
// Assumes the screen's root view starts at the top of the window (true for
// these header-less stack screens).
export type FloatingBackAnchor = {
  ref: RefObject<ComponentRef<typeof View> | null>;
  onLayout: () => void;
  top: number | null;
};

export function useFloatingBackAnchor(): FloatingBackAnchor {
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  const [top, setTop] = useState<number | null>(null);
  const measured = useRef(false);
  const onLayout = useCallback(() => {
    if (measured.current) return;
    ref.current?.measureInWindow((_x: number, y: number) => {
      if (measured.current || !Number.isFinite(y)) return;
      measured.current = true;
      setTop(y);
    });
  }, []);
  return { ref, onLayout, top };
}

// The empty spot a header keeps for the floating back button.
export function FloatingBackSpot({ anchor, style }: { anchor: FloatingBackAnchor; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      ref={anchor.ref}
      onLayout={anchor.onLayout}
      collapsable={false}
      accessible={false}
      style={[{ width: FLOATING_BACK_SIZE, height: FLOATING_BACK_SIZE, flexShrink: 0 }, style]}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: spacing.md,
    width: FLOATING_BACK_SIZE,
    height: FLOATING_BACK_SIZE,
    borderRadius: FLOATING_BACK_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    // Android draws by elevation, not zIndex, over a ScrollView.
    elevation: 6,
  },
  // WINE (#3D0C1C) at 92%, with the header button's border.
  playroom: { backgroundColor: 'rgba(61,12,28,0.92)', borderWidth: 1, borderColor: CARD_BORDER },
  // Navy (#0F2A48) at 60%.
  classic: { backgroundColor: 'rgba(15,42,72,0.6)' },
});
