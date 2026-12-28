import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { reminderDue } from '../../lib/irisAiNotice';

const CHECK_EVERY_MS = 30 * 1000;

// Calls onDue every three hours while the chat stays open, typed or voice:
// counted from when this chat screen was opened, then from the last reminder.
// Switching between typed and voice, a visit to a book page or a while in the
// background doesn't restart the count; one that came due meanwhile is shown
// on return.
export function useIrisAiReminder(onDue: () => void) {
  const onDueRef = useRef(onDue);
  onDueRef.current = onDue;
  const sinceRef = useRef<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      const check = () => {
        if (AppState.currentState !== 'active') return;
        const now = Date.now();
        if (sinceRef.current === null || !reminderDue(sinceRef.current, now)) return;
        sinceRef.current = now;
        onDueRef.current();
      };

      if (sinceRef.current === null) sinceRef.current = Date.now();
      else check();
      const timer = setInterval(check, CHECK_EVERY_MS);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') check();
      });
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [])
  );
}
