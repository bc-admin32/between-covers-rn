import { useCallback, useSyncExternalStore } from 'react';
import { Platform, StatusBar } from 'react-native';
import { useFocusEffect } from 'expo-router';

// The app-wide status bar has dark icons (app/_layout.tsx), since most
// screens are light. Dark screens (the PlayRoom home, the PlayRoom rooms'
// plum strip, the Confessions, the book page's navy top, the paywall) call
// this so the icons turn light while the screen is on screen; the app-wide
// setting comes back when it loses focus (tab switch, pushed screen, back)
// or when `enabled` turns false. On Android the app is edge-to-edge, so the
// bar is always transparent over the page and only the icon color changes.
//
// iPhone: apps built with the iOS 27 SDK ignore the app-level status bar
// calls, so <StatusBar> alone leaves the icons white everywhere. The color
// has to come from the screens themselves: app.json turns on
// UIViewControllerBasedStatusBarAppearance (needs a new build), and the root
// Stack gives every screen the current tone (useStatusBarScreenOptions).
// Nested stacks set none of their own, so they follow the root one.
// Android must not get the option: it would fight the <StatusBar> entries.
type Tone = 'light' | 'dark';

let lightScreens = 0;
let tone: Tone = 'dark';
const listeners = new Set<() => void>();

function changeLightScreens(by: 1 | -1) {
  lightScreens += by;
  // Settle after both the old screen's blur and the new one's focus, so
  // going from one dark screen to another does not flash dark icons.
  setImmediate(() => {
    const next: Tone = lightScreens > 0 ? 'light' : 'dark';
    if (next === tone) return;
    tone = next;
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useStatusBarScreenOptions(): { statusBarStyle?: Tone } {
  const current = useSyncExternalStore(subscribe, () => tone);
  return Platform.OS === 'ios' ? { statusBarStyle: current } : {};
}

export function useLightStatusBarWhileFocused(enabled = true): void {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const entry = StatusBar.pushStackEntry({ barStyle: 'light-content', animated: true });
      changeLightScreens(1);
      return () => {
        StatusBar.popStackEntry(entry);
        changeLightScreens(-1);
      };
    }, [enabled])
  );
}
