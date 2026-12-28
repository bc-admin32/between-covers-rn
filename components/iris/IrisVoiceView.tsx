import { useEffect, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import {
  View, Text, Image, Pressable, Animated, Easing, StyleSheet, ScrollView, Linking, AccessibilityInfo,
  useWindowDimensions,
} from 'react-native';
import { spacing } from '../../lib/theme';
import { breadcrumb } from '../../lib/crashCapture';
import type { VoiceErrorKind, VoicePhase } from './useIrisVoiceLoop';
import IrisBookCard from './IrisBookCard';
import type { IrisBook } from '../../lib/irisBooks';
import { IRIS_AI_REMINDER } from '../../lib/irisAiNotice';

const CIRCLE = 168;
const TRAY_HEIGHT = 84;
// 512×512, already framed for a circle (face centred, head and shoulders in).
// Transparent background, so the light blue circle shows behind her.
const AVATAR = require('../../assets/images/iris-voice-avatar.png');

const A11Y_LABELS: Record<VoicePhase, string> = {
  idle: 'Iris voice chat',
  listening: 'Iris is listening',
  hearing: 'Iris hears you',
  thinking: 'Iris is thinking',
  speaking: 'Iris is speaking. Double-tap to interrupt.',
};

const ERROR_TEXT: Record<VoiceErrorKind, string> = {
  mic: 'Iris needs microphone access for voice chat.',
  offline: 'No connection — check your internet and try again.',
  failed: 'Iris stepped away for a moment — try again?',
};

type Props = {
  phase: VoicePhase;
  level: Animated.Value; // 0–1, Iris's playback level
  micLevel: Animated.Value; // 0–1, the user's voice while phase is 'hearing'
  replyText: string | null; // shown when a reply came back without audio
  books: IrisBook[]; // every book recommended this session, newest first (the tray)
  onOpenBook: (book: IrisBook) => void;
  error: VoiceErrorKind | null;
  onPressCircle: () => void;
  // A subtle line under Iris (e.g. voice was paused because the app went to
  // the background). Errors take priority.
  notice?: string | null;
  // 0 until the "Iris is AI" reminder comes due (every three hours), then one
  // more each time. Shown under Iris from then on.
  aiReminder: number;
};

// State is shown only by the circle: dimmed while the mic is off (starting
// up, paused, failed), a soft steady ring while listening, a glow that
// follows the user's voice once she hears them, a slow soft breathing glow
// while thinking, and a glow that follows Iris's voice while she speaks. No
// status words on screen; screen readers get labels instead. The chat
// header above always says she's AI.
export default function IrisVoiceView({ phase, level, micLevel, replyText, books, onOpenBook, error, onPressCircle, notice, aiReminder }: Props) {
  // Small phone, or large phone text: less empty space, so her picture never
  // covers the header above.
  const { height, fontScale } = useWindowDimensions();
  const compact = height / Math.max(fontScale, 1) < 640;
  const breath = useRef(new Animated.Value(0)).current;
  // A ring that pulses out once when the circle is tapped while she's
  // starting up or listening (the tap doesn't start anything: she listens
  // on her own), so the tap visibly registers.
  const tapPulse = useRef(new Animated.Value(0)).current;

  const handlePress = () => {
    if (phase === 'idle' || phase === 'listening' || phase === 'hearing') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      tapPulse.stopAnimation();
      tapPulse.setValue(0);
      Animated.timing(tapPulse, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }
    // Speaking: interrupts her. Paused: turns voice back on.
    onPressCircle();
  };

  useEffect(() => {
    if (phase !== 'thinking') {
      breath.stopAnimation();
      breath.setValue(0);
      return;
    }
    breadcrumb('voice: thinking animation start (native driver)');
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => {
      breadcrumb('voice: thinking animation stop');
      loop.stop();
    };
  }, [phase, breath]);

  // Announce only when a screen reader is on: the native announce call is a
  // suspect in the iOS 1.7.0 crash on mic tap, so most users never make it.
  const screenReaderOnRef = useRef(false);
  useEffect(() => {
    let mounted = true;
    breadcrumb('voice: isScreenReaderEnabled');
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => { if (mounted) screenReaderOnRef.current = on; })
      .catch(() => {});
    breadcrumb('voice: screenReaderChanged subscribe');
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (on) => {
      screenReaderOnRef.current = on;
    });
    return () => {
      mounted = false;
      breadcrumb('voice: screenReaderChanged unsubscribe');
      sub.remove();
    };
  }, []);

  // Iris is speaking over the screen reader during playback, so only
  // announce the quiet states.
  // A reminder that comes due while she's speaking (or the user is) waits for
  // the next quiet state, and is read together with it.
  const announcedReminderRef = useRef(0);
  const announcedPhaseRef = useRef<VoicePhase | null>(null);
  useEffect(() => {
    const newPhase = announcedPhaseRef.current !== phase;
    announcedPhaseRef.current = phase;
    if (!screenReaderOnRef.current) return;
    if (phase === 'speaking' || phase === 'hearing') return;
    const words: string[] = [];
    if (aiReminder > announcedReminderRef.current) {
      announcedReminderRef.current = aiReminder;
      words.push(IRIS_AI_REMINDER);
    }
    if (newPhase && phase !== 'idle') words.push(A11Y_LABELS[phase]);
    if (words.length === 0) return;
    breadcrumb(`voice: announce ${phase}`);
    AccessibilityInfo.announceForAccessibility(words.join(' '));
  }, [phase, aiReminder]);

  const speakingGlow = {
    opacity: level.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.8], extrapolate: 'clamp' }),
    transform: [{ scale: level.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.4], extrapolate: 'clamp' }) }],
  };
  const hearingGlow = {
    opacity: micLevel.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.7], extrapolate: 'clamp' }),
    transform: [{ scale: micLevel.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.3], extrapolate: 'clamp' }) }],
  };
  const tapRing = {
    opacity: tapPulse.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.6, 0] }),
    transform: [{ scale: tapPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }],
  };
  const thinkingGlow = {
    opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.35] }),
    transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.14] }) }],
  };

  return (
    <View style={styles.screen}>
      <View style={styles.container}>
        <View style={styles.stage}>
          {phase === 'listening' && <View pointerEvents="none" style={styles.listeningRing} />}
          {phase === 'hearing' && <Animated.View pointerEvents="none" style={[styles.glow, hearingGlow]} />}
          {phase === 'speaking' && <Animated.View pointerEvents="none" style={[styles.glow, speakingGlow]} />}
          {phase === 'thinking' && <Animated.View pointerEvents="none" style={[styles.glow, thinkingGlow]} />}
          <Animated.View pointerEvents="none" style={[styles.tapRing, tapRing]} />
          <Pressable
            onPress={handlePress}
            style={[styles.circle, phase === 'idle' && styles.circleOff]}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS[phase]}
            accessibilityState={{ busy: phase === 'thinking' }}
          >
            <Image source={AVATAR} style={styles.avatar} resizeMode="cover" accessibilityIgnoresInvertColors />
          </Pressable>
        </View>

        {aiReminder > 0 && <Text style={styles.aiReminder} maxFontSizeMultiplier={2}>{IRIS_AI_REMINDER}</Text>}

        <View style={[styles.below, compact && styles.belowCompact, aiReminder > 0 && styles.belowReminder]}>
          {error ? (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <Text style={styles.errorText}>{ERROR_TEXT[error]}</Text>
              {error === 'mic' && (
                <Text style={styles.settingsLink} onPress={() => Linking.openSettings()} suppressHighlighting>
                  Open Settings
                </Text>
              )}
            </View>
          ) : notice ? (
            <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>
          ) : replyText ? (
            <ScrollView style={styles.replyScroll} contentContainerStyle={styles.replyContent} showsVerticalScrollIndicator={false}>
              <Text style={styles.replyText} selectable>{replyText}</Text>
            </ScrollView>
          ) : null}
        </View>
      </View>

      {/* Every book Iris recommended this session, newest first, pinned at
          the bottom. The slot is always there, so the face doesn't move when
          the first book arrives. Errors and the reply text don't hide it. */}
      <View style={styles.traySlot}>
        {books.length > 0 && (
          <ScrollView
            horizontal
            contentContainerStyle={styles.trayContent}
            showsHorizontalScrollIndicator={false}
            accessibilityLabel="Books Iris recommended"
          >
            {books.map((b) => (
              <IrisBookCard key={b.workId} book={b} onPress={onOpenBook} style={styles.trayCard} />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  // The space around the circle shrinks when there's no room for it.
  stage: { width: CIRCLE * 1.6, height: CIRCLE * 1.6, minHeight: CIRCLE + 16, flexShrink: 1, alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2,
    backgroundColor: '#E7AEB7',
  },
  // Listening: a soft steady ring just outside the circle.
  listeningRing: {
    position: 'absolute',
    width: CIRCLE + 16, height: CIRCLE + 16, borderRadius: (CIRCLE + 16) / 2,
    borderWidth: 3, borderColor: 'rgba(231,174,183,0.7)',
  },
  tapRing: {
    position: 'absolute',
    width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2,
    borderWidth: 3, borderColor: '#E7AEB7',
  },
  // The mic is off (starting up, paused, failed).
  circleOff: { opacity: 0.55 },
  // The shadow lives on the circle and the round crop on the image, so the
  // crop doesn't clip the shadow on iOS.
  circle: {
    width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2,
    backgroundColor: '#CFDFEE',
    shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 4,
  },
  avatar: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2 },
  aiReminder: {
    textAlign: 'center', fontSize: 14, lineHeight: 20, fontWeight: '700', color: '#0F2A48',
    backgroundColor: '#CFDFEE', borderRadius: 12, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
  },
  // Shrinks on short screens so the reminder never pushes into the books.
  below: { minHeight: 120, maxHeight: 200, flexShrink: 1, width: '100%', marginTop: spacing.lg, alignItems: 'center' },
  belowCompact: { minHeight: 48 },
  belowReminder: { marginTop: spacing.sm },
  errorBox: { alignItems: 'center', gap: spacing.xs },
  errorText: { textAlign: 'center', fontSize: 13, color: '#B09A7E', fontStyle: 'italic' },
  // Same look as the chat's "Voice conversations return next week." line.
  notice: { textAlign: 'center', fontSize: 12, color: '#B09A7E', fontStyle: 'italic', paddingHorizontal: spacing.md },
  settingsLink: { fontSize: 13, color: '#B83255', fontWeight: '600', textDecorationLine: 'underline' },
  replyScroll: { width: '100%' },
  replyContent: { paddingHorizontal: spacing.sm },
  replyText: { textAlign: 'center', fontSize: 15, color: '#1a1a1a', lineHeight: 22, fontWeight: '300' },
  // One row of cards: cover 66 + card padding and border.
  traySlot: { height: TRAY_HEIGHT, marginTop: spacing.sm, justifyContent: 'center' },
  trayContent: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  trayCard: { width: 260 },
});
