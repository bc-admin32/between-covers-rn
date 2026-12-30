import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE } from '../lib/api';
import { updateToShow, type UpdatePromptInfo, type UpdateSnooze } from '../lib/appVersion';
import { PR } from '../lib/playroomPage';
import { useAnyPopupOpen } from '../lib/popups';
import { getStore, openStoreListing, STORE_LABEL, type StoreName } from '../lib/storeLinks';
import { spacing } from '../lib/theme';
import { InlineError, LinesButton } from './lines/LinesUI';

const SNOOZE_KEY = 'bc_update_not_now';
const DEFAULT_MESSAGE = 'A new version of\nBetween Covers is here ✨';
// Let the screen, and anything it opens by itself, come up first.
const SETTLE_MS = 1500;
// Back in the app after this long counts as opening it again.
const RECHECK_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

// This store's versions. Public, so it's sent without a token, guest or not.
export async function fetchStoreVersion(store: StoreName): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/guest/app-version?store=${store}`, { signal: controller.signal });
    return res.ok ? await res.json() : null;
  } finally {
    clearTimeout(timer);
  }
}

// What to show now, or null. Any failure is null.
async function check(store: StoreName): Promise<UpdatePromptInfo | null> {
  try {
    const [answer, saved] = await Promise.all([fetchStoreVersion(store), AsyncStorage.getItem(SNOOZE_KEY)]);
    const snooze = saved ? JSON.parse(saved) as UpdateSnooze : null;
    // The installed build's own version. Constants.expoConfig's can come from
    // an over-the-air update instead.
    return updateToShow(Application.nativeApplicationVersion, answer, snooze, Date.now());
  } catch {
    return null;
  }
}

// `ready`: the app is open and the launch update check is done.
// `onMainScreen`: one of the five tabs' own screens, so never a voice chat, a
// Live, a thread, sign-in or onboarding. `onShown` hides what's behind from
// Android's screen reader.
export default function UpdatePrompt({ ready, onMainScreen, onShown }: {
  ready: boolean; onMainScreen: boolean; onShown: (shown: boolean) => void;
}) {
  const [store] = useState(getStore);
  const [info, setInfo] = useState<UpdatePromptInfo | null>(null);
  const showing = useRef(false);
  useEffect(() => { showing.current = !!info; }, [info]);

  useEffect(() => {
    if (!ready || !store) return;
    let cancelled = false;
    let checkedAt = 0;
    const run = () => {
      checkedAt = Date.now();
      check(store).then((next) => { if (!cancelled) setInfo(next); });
    };
    run();
    // A message already up is checked again each time, so a minimum that was
    // cleared, or an update just installed, lets them straight in.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && (showing.current || Date.now() - checkedAt > RECHECK_MS)) run();
    });
    return () => { cancelled = true; sub.remove(); };
  }, [ready, store]);

  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const popupOpen = useAnyPopupOpen();
  const clear = ready && !!info && onMainScreen && !typing && !popupOpen;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!clear) { setSettled(false); return; }
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [clear]);

  const shown = clear && settled;
  useEffect(() => { onShown(shown); }, [shown, onShown]);

  if (!shown || !info || !store) return null;
  return (
    <UpdateMessage
      info={info}
      store={store}
      onClose={() => setInfo(null)}
      onNotNow={() => {
        const snooze: UpdateSnooze = { version: info.version, at: Date.now() };
        AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify(snooze)).catch(() => {});
        setInfo(null);
      }}
    />
  );
}

// Drawn over the app rather than as a Modal: on iPhone two Modals can't be open
// at once, so this could have blocked another one from opening.
export function UpdateMessage({ info, store, onNotNow, onClose }: {
  info: UpdatePromptInfo; store: StoreName; onNotNow: () => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  const text = info.message ?? DEFAULT_MESSAGE;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(text);
  }, [text]);

  // Android's Back is "Not now"; with no "Not now" it leaves the app as usual.
  const notNow = useRef(onNotNow);
  useEffect(() => { notNow.current = onNotNow; });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (info.required) BackHandler.exitApp();
      else notNow.current();
      return true;
    });
    return () => sub.remove();
  }, [info.required]);

  const update = async () => {
    setError(null);
    if (!(await openStoreListing(store))) {
      setError(`We couldn't open the ${STORE_LABEL[store]}. Open it and search for Between Covers.`);
      return;
    }
    if (!info.required) onClose();
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} accessibilityViewIsModal>
      <View style={styles.sheet}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}
        >
          <Text style={styles.message} accessibilityRole="header" maxFontSizeMultiplier={1.8}>{text}</Text>
          <InlineError text={error} />
          <LinesButton label="Update" onPress={update} />
          {!info.required && <LinesButton label="Not now" tone="outline" onPress={onNotNow} />}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { justifyContent: 'flex-end', backgroundColor: PR.overlay },
  sheet: { maxHeight: '90%', backgroundColor: PR.card, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  scroll: { flexGrow: 0 },
  content: { gap: 12, paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  message: { fontSize: 26, lineHeight: 32, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center', marginBottom: spacing.sm },
});
