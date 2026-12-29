import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { PR } from '../../lib/playroomPage';
import { spacing } from '../../lib/theme';
import { Info } from '../icons';
import { CHAMPAGNE } from '../playroom/playroomStyle';
import { LinesSheet } from './LinesUI';

// Kept through sign-out: it shows by itself once per device, not per member.
const SEEN_KEY = 'bc_lines_welcome_seen';
// Let the screen finish sliding in first.
const WELCOME_DELAY_MS = 500;

const STEPS = [
  { name: 'Before We Begin', text: 'Join the conversation before you start.' },
  { name: 'Update My Progress', text: "Select the last chapter you've finished to unlock conversations." },
  { name: 'Read & React', text: 'Share your thoughts without spoilers from future chapters.' },
  { name: 'Tapped Out', text: 'Not your book? Tell us where you stopped.' },
  { name: 'The Final Word', text: 'Finish the book to unlock the full discussion.' },
];

// "How It Works" in the header and its sheet, which also opens by itself the
// first time. `wait`: another sheet is open, so hold it until that closes.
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
      <TouchableOpacity style={styles.link} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="How It Works">
        <Info size={18} color={CHAMPAGNE} />
        <Text style={styles.linkText}>How It Works</Text>
      </TouchableOpacity>
      <LinesSheet visible={open} title="How It Works" onClose={close}>
        {STEPS.map((s) => (
          <Text key={s.name} style={styles.step}><Text style={styles.name}>{s.name}:</Text> {s.text}</Text>
        ))}
        <Text style={styles.closing} accessibilityLabel="Your book. Your pace. Your people.">Your book. Your pace. Your people. 💕</Text>
      </LinesSheet>
    </>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: spacing.md },
  linkText: { flexShrink: 1, fontSize: 14, color: CHAMPAGNE, fontFamily: 'Nunito_700Bold' },
  step: { fontSize: 16, lineHeight: 24, color: PR.bodyStrong, fontFamily: 'Nunito_400Regular', marginBottom: spacing.sm },
  name: { color: PR.heading, fontFamily: 'Nunito_700Bold' },
  closing: { fontSize: 20, lineHeight: 26, color: PR.rose, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center', marginTop: spacing.sm },
});
