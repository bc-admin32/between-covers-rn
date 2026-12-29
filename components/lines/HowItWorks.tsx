import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { PR } from '../../lib/playroomPage';
import { spacing } from '../../lib/theme';
import { LINES_TAGLINE } from './LinesEntryRow';
import { LinesButton, LinesSheet } from './LinesUI';

// Kept through sign-out: the welcome shows once per device, not per member.
const SEEN_KEY = 'bc_lines_welcome_seen';
// Let the screen finish sliding in first.
const WELCOME_DELAY_MS = 500;

const STEPS = [
  { emoji: '📖', lead: 'Tell us where you are.', rest: 'Mark the last chapter you finished, and everything up to there unlocks.' },
  { emoji: '🔒', lead: 'No spoilers.', rest: "Later chapters stay locked until you've read them." },
  { emoji: '💬', lead: 'Leave a note.', rest: 'Share it with everyone, or keep it private, just for you.' },
  { emoji: '🚪', lead: 'Not feeling it?', rest: 'Tap out and tell us why. No judgment.' },
];

// The "How it works" link and its sheet, which also opens by itself the first
// time. `wait`: another sheet is open, so hold the welcome until it closes.
export default function HowItWorks({ wait }: { wait: boolean }) {
  const [open, setOpen] = useState(false);

  useFocusEffect(useCallback(() => {
    if (wait) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      // If it can't be read, leave it to the link rather than show it every time.
      const seen = await AsyncStorage.getItem(SEEN_KEY).catch(() => '1');
      if (!seen && !cancelled) setOpen(true);
    }, WELCOME_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [wait]));

  const close = () => {
    setOpen(false);
    AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
  };

  return (
    <>
      <TouchableOpacity style={styles.link} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={styles.linkText}>How it works</Text>
      </TouchableOpacity>
      <LinesSheet visible={open} title={LINES_TAGLINE} onClose={close}>
        {STEPS.map((s) => (
          // One stop per line for screen readers, without the emoji's name.
          <View key={s.lead} style={styles.step} accessible accessibilityLabel={`${s.lead} ${s.rest}`}>
            <Text style={styles.emoji} maxFontSizeMultiplier={1.4}>{s.emoji}</Text>
            <Text style={styles.text}><Text style={styles.lead}>{s.lead}</Text> {s.rest}</Text>
          </View>
        ))}
        <LinesButton label="Let's read" onPress={close} />
      </LinesSheet>
    </>
  );
}

const styles = StyleSheet.create({
  // Sits in the gap under the header.
  link: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, marginTop: -spacing.sm, marginBottom: spacing.xs },
  linkText: { fontSize: 14, color: PR.rose, fontFamily: 'Nunito_700Bold', textDecorationLine: 'underline' },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: spacing.sm },
  emoji: { fontSize: 20, lineHeight: 24 },
  text: { flex: 1, fontSize: 16, lineHeight: 24, color: PR.bodyStrong, fontFamily: 'Nunito_400Regular' },
  lead: { color: PR.heading, fontFamily: 'Nunito_700Bold' },
});
