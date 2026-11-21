import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Animated, StyleSheet, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

// Scroll-to-reply for the thread screens, used when they're opened from a
// reply notification (?replyId=…). Once the replies are loaded and the target
// has been laid out, the ScrollView scrolls it near the top and it gets a
// short highlight. If the target isn't among the loaded replies (another
// page, deleted, author blocked) nothing happens and the thread just opens.
//
// Each reply is wrapped in <ReplyAnchor>, which must be a direct child of the
// ScrollView's content so its onLayout y is a scroll offset.

const TOP_GAP = 80;
// Lets images and media above the target settle before measuring.
const SCROLL_DELAY_MS = 300;
const HIGHLIGHT_HOLD_MS = 600;
const HIGHLIGHT_FADE_MS = 1200;

export type ReplyAnchorController = {
  targetId: string | null;
  highlight: Animated.Value;
  onLayout: (replyId: string, e: LayoutChangeEvent) => void;
};

export function useReplyAnchor(
  scrollRef: RefObject<ScrollViewInstance | null>,
  targetId: string | null,
  ready: boolean,
  replyIds: string[],
): ReplyAnchorController {
  const positions = useRef(new Map<string, number>());
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlight = useRef(new Animated.Value(0)).current;
  const readyRef = useRef(ready);
  readyRef.current = ready;

  const tryScroll = useCallback(() => {
    if (done.current || !targetId || !readyRef.current) return;
    if (!positions.current.has(targetId)) return;
    done.current = true;
    timer.current = setTimeout(() => {
      const y = positions.current.get(targetId) ?? 0;
      scrollRef.current?.scrollTo({ y: Math.max(0, y - TOP_GAP), animated: true });
      highlight.setValue(1);
      Animated.sequence([
        Animated.delay(HIGHLIGHT_HOLD_MS),
        Animated.timing(highlight, { toValue: 0, duration: HIGHLIGHT_FADE_MS, useNativeDriver: true }),
      ]).start();
    }, SCROLL_DELAY_MS);
  }, [targetId, scrollRef, highlight]);

  // Loaded: not on this page → give up (just open the thread); laid out
  // already → scroll now.
  const present = !!targetId && replyIds.includes(targetId);
  useEffect(() => {
    if (!ready || !targetId || done.current) return;
    if (!present) { done.current = true; return; }
    tryScroll();
  }, [ready, targetId, present, tryScroll]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onLayout = useCallback((replyId: string, e: LayoutChangeEvent) => {
    positions.current.set(replyId, e.nativeEvent.layout.y);
    if (replyId === targetId) tryScroll();
  }, [targetId, tryScroll]);

  return { targetId, highlight, onLayout };
}

export function ReplyAnchor({ replyId, anchor, children }: {
  replyId: string; anchor: ReplyAnchorController; children: ReactNode;
}) {
  const isTarget = replyId === anchor.targetId;
  return (
    <Animated.View onLayout={(e) => anchor.onLayout(replyId, e)}>
      {children}
      {/* A tint over the reply (after it, so opaque cards don't hide it). */}
      {isTarget && (
        <Animated.View pointerEvents="none" style={[styles.highlight, { opacity: anchor.highlight }]} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  highlight: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    backgroundColor: 'rgba(184, 50, 85, 0.14)',
  },
});
