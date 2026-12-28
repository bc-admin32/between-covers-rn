import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useFocusEffect } from 'expo-router';
import {
  IRIS_AI_REMINDER_KEY, parseShownAt, reminderDueInChat, reminderDueOnOpen,
} from '../../lib/irisAiNotice';

const CHECK_EVERY_MS = 30 * 1000;

// Calls onDue each time the "Iris is AI" reminder has to be shown while the
// chat screen is in front, typed or voice. atStart: the chat was just opened,
// so the reminder goes above the first message.
export function useIrisAiReminder(onDue: (atStart: boolean) => void) {
  const onDueRef = useRef(onDue);
  onDueRef.current = onDue;
  const shownAtRef = useRef<number | null>(null);
  const checkedRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      let opening = false;

      // Read again on every open: another chat screen may have shown it.
      const checkOnOpen = async () => {
        if (opening) return;
        opening = true;
        try {
          const saved = parseShownAt(await SecureStore.getItemAsync(IRIS_AI_REMINDER_KEY));
          if (saved !== null) shownAtRef.current = saved;
        } catch {
          // Can't read it: go by what this screen knows (nothing → show it).
        }
        opening = false;
        if (!focused) return;
        const atStart = !checkedRef.current;
        checkedRef.current = true;
        if (reminderDueOnOpen(shownAtRef.current, Date.now())) show(atStart);
      };

      const show = (atStart: boolean) => {
        const now = Date.now();
        shownAtRef.current = now;
        SecureStore.setItemAsync(IRIS_AI_REMINDER_KEY, String(now)).catch(() => {});
        onDueRef.current(atStart);
      };

      checkOnOpen();
      const timer = setInterval(() => {
        if (opening || AppState.currentState !== 'active') return;
        if (reminderDueInChat(shownAtRef.current, Date.now())) show(false);
      }, CHECK_EVERY_MS);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') checkOnOpen();
      });
      return () => {
        focused = false;
        clearInterval(timer);
        sub.remove();
      };
    }, [])
  );
}
