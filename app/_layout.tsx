import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import {
  useGlobalSearchParams, usePathname, useRouter, useRootNavigationState, useSegments,
} from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { useFonts } from 'expo-font';
import { analytics, HeyCatchProvider } from '@heycatch/sdk';
import { colors } from '../lib/theme';
import { useStatusBarScreenOptions } from '../lib/statusBarTone';
import { withIAPContext } from '../lib/iap-shim';
import { initAnalytics, track, sendPendingCrashReports, setScreen } from '../lib/analytics';
import { needsAgeGate } from '../lib/ageCheck';
import { captureFromUrl } from '../lib/attribution';
import UpdatePrompt from '../components/UpdatePrompt';
import { routeForNotification } from '../lib/notificationRoutes';
import {
  hasLaunchRouted, isAppArea, isAppOpen, setAppOpen, setPendingRoute, takePendingRoute,
} from '../lib/pendingNav';

// Notification taps already handled in this JS session (see the tap handler).
const handledNotificationIds = new Set<string>();

// HeyCatch (product analytics, wraps posthog-react-native) — separate from
// this app's own lib/analytics.ts track() calls below, not a replacement.
// Identity (setIdentity/setPersonProperties) is deliberately not wired yet.
analytics.init({
  projectKey: 'hck_pk_0c1TnsZjQG-nAS8UbZmQJyQv5vAfwnYG',
  install: {
    framework: 'react-native',
    frameworkVersion: '0.81.5', // confirmed via package.json's react-native dep
    agent: 'claude-code',
  },
});

// Fonts are natively bundled via expo-font plugin in app.json.
// We still call useFonts() so they're registered under these exact keys
// on iOS (which would otherwise use the PostScript name, e.g. 'Nunito-Bold').
// SplashScreen.preventAutoHideAsync() holds the splash open until ready.
SplashScreen.preventAutoHideAsync();

// The five tabs' own screens, where the "Update available" message may show.
const MAIN_SCREENS = new Set(['/home', '/cozy', '/library', '/lounge', '/profile']);

function RootLayout() {
  const router = useRouter();
  const statusBarOptions = useStatusBarScreenOptions();

  // Root navigator readiness. useRootNavigationState() returns undefined until
  // the <Stack> below mounts; deep-link / notification handlers can fire (cold
  // start via OAuth redirect or notification tap) before that, so navigating
  // immediately throws "Attempted to navigate before mounting the Root Layout
  // component." We stash the target and flush it once the navigator is ready.
  const navigationState = useRootNavigationState();
  const navReadyRef = useRef(false);
  const pendingNavRef = useRef<string | null>(null);

  // screen_view: the route pattern, without groups or params, e.g. "/cozy",
  // "/book", "/submissions/[type]". lib/analytics times each screen.
  const segments = useSegments() as string[];
  const screen = '/' + segments.filter((s) => !(s.startsWith('(') && s.endsWith(')'))).join('/');
  useEffect(() => {
    setScreen(screen);
  }, [screen]);

  useEffect(() => {
    navReadyRef.current = !!navigationState?.key;
    if (navReadyRef.current && pendingNavRef.current) {
      const target = pendingNavRef.current;
      pendingNavRef.current = null;
      router.push(target as any);
    }
  }, [navigationState?.key]);

  // OTA apply-on-launch. By default expo-updates fetches in the background and
  // applies on the NEXT cold start (fallbackToCacheTimeout: 0). Here we check on
  // mount and, only if an update is actually available, fetch it and reload so
  // it applies on THIS launch instead. Release builds only — guarded by !__DEV__
  // (Expo Go / dev-client skip it) and Updates.isEnabled. Best-effort: any error
  // is swallowed and the app starts normally; reloadAsync fires only after a
  // successful fetch, so there's no reload loop and no blocking spinner.
  // `launchUpdateDone`: that check has finished and isn't about to reload.
  const [launchUpdateDone, setLaunchUpdateDone] = useState(__DEV__ || !Updates.isEnabled);
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        const u = await Updates.checkForUpdateAsync();
        if (cancelled) return;
        if (!u.isAvailable) { setLaunchUpdateDone(true); return; }
        await Updates.fetchUpdateAsync();
        if (cancelled) return;
        await Updates.reloadAsync();
      } catch {
        // Never let an update check crash or block startup.
        if (!cancelled) setLaunchUpdateDone(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Navigate now if the navigator is mounted, otherwise defer until it is.
  const navigateWhenReady = (path: string) => {
    if (navReadyRef.current) {
      router.push(path as any);
    } else {
      pendingNavRef.current = path;
    }
  };

  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    DancingScript_400Regular: require('@expo-google-fonts/dancing-script/400Regular/DancingScript_400Regular.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    DancingScript_700Bold: require('@expo-google-fonts/dancing-script/700Bold/DancingScript_700Bold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Cormorant_400Regular_Italic: require('@expo-google-fonts/cormorant/400Regular_Italic/Cormorant_400Regular_Italic.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Cormorant_600SemiBold: require('@expo-google-fonts/cormorant/600SemiBold/Cormorant_600SemiBold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Cormorant_700Bold: require('@expo-google-fonts/cormorant/700Bold/Cormorant_700Bold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Cormorant_700Bold_Italic: require('@expo-google-fonts/cormorant/700Bold_Italic/Cormorant_700Bold_Italic.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    GreatVibes_400Regular: require('@expo-google-fonts/great-vibes/400Regular/GreatVibes_400Regular.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Lato_700Bold: require('@expo-google-fonts/lato/700Bold/Lato_700Bold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_400Regular: require('@expo-google-fonts/nunito/400Regular/Nunito_400Regular.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_400Regular_Italic: require('@expo-google-fonts/nunito/400Regular_Italic/Nunito_400Regular_Italic.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_600SemiBold: require('@expo-google-fonts/nunito/600SemiBold/Nunito_600SemiBold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_700Bold: require('@expo-google-fonts/nunito/700Bold/Nunito_700Bold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_700Bold_Italic: require('@expo-google-fonts/nunito/700Bold_Italic/Nunito_700Bold_Italic.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_800ExtraBold: require('@expo-google-fonts/nunito/800ExtraBold/Nunito_800ExtraBold.ttf'),
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Nunito_800ExtraBold_Italic: require('@expo-google-fonts/nunito/800ExtraBold_Italic/Nunito_800ExtraBold_Italic.ttf'),
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  useEffect(() => {
    // Send last launch's crash reports first, without waiting on anything:
    // if this launch also dies early, they've already gone out.
    sendPendingCrashReports();
    initAnalytics().then(() => {
      track('app_open', { coldStart: true });
    });
  }, []);

  useEffect(() => {
    const handleDeepLink = ({ url }: { url: string }) => {
      console.log('GOT URL:', url);
      captureFromUrl(url);
      if (url.includes('redirect')) {
        try {
          const parsed = new URL(url);
          const code = parsed.searchParams.get('code');
          // `state` carries the sign-in provider (set in login.tsx's authorize
          // URL); forward it so redirect.tsx can resolve method deterministically
          // even when this Linking path wins the redirect race.
          const state = parsed.searchParams.get('state');
          console.log('CODE:', code);
          if (code) {
            const query = state
              ? `?code=${code}&state=${encodeURIComponent(state)}`
              : `?code=${code}`;
            navigateWhenReady(`/(auth)/redirect${query}`);
          }
        } catch (e) {
          console.log('URL parse error:', e);
        }
      }
    };

    const subscription = Linking.addEventListener('url', handleDeepLink);

    Linking.getInitialURL().then((url) => {
      if (url) handleDeepLink({ url });
    });

    return () => subscription.remove();
  }, []);

  // Clear app icon badge whenever the app returns to foreground. Belt-and-suspenders
  // for users whose server-side silent badge-clear push didn't deliver (force-quit,
  // notification never opened, etc.).
  useEffect(() => {
    Notifications.setBadgeCountAsync(0).catch(() => {});
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        Notifications.setBadgeCountAsync(0).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // "App open" tracking for notification targets (lib/pendingNav.ts): open
  // once the launch gate has routed AND we're inside the app (not splash,
  // login/age gate/paywall, onboarding). The reply landing route is skipped:
  // it's transient and decides for itself from the screen underneath it. As
  // soon as the app is open, a parked target (cold-start tap, a tap that came
  // in on login, a Fire deepLink) is opened.
  const [launched, setLaunched] = useState(false);
  const segmentsKey = segments.join('/');
  const onReplyRoute = segments[0] === '(tabs)' && segments[1] === 'lounge'
    && ((segments[2] as string) === 'reply' || (segments[2] as string) === 'post');
  useEffect(() => {
    if (onReplyRoute) return;
    const open = hasLaunchRouted() && isAppArea(segments);
    setAppOpen(open);
    if (!open) return;
    setLaunched(true);
    const target = takePendingRoute();
    if (target) router.push(target as any);
    // segmentsKey stands in for segments (a new array every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentsKey]);

  // A direct link can open a screen without going through launch
  // (app/index.tsx), so the first in-app screen waits here for the 18+ check
  // (lib/ageCheck.ts) and goes to the gate if it's still needed; the gate then
  // carries on to the screen. Policies stay readable, and the reply landing
  // route shows nothing itself.
  const pathname = usePathname();
  const linkParams = useGlobalSearchParams();
  const [ageCleared, setAgeCleared] = useState(false);
  const awaitingAge = !ageCleared && isAppArea(segments) && segments[0] !== 'legal' && !onReplyRoute;
  useEffect(() => {
    if (!awaitingAge || !navigationState?.key) return;
    let cancelled = false;
    needsAgeGate().then((needed) => {
      if (cancelled) return;
      if (!needed) { setAgeCleared(true); return; }
      const query = Object.entries(linkParams)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');
      const next = query ? `${pathname}?${query}` : pathname;
      router.replace(`/(auth)/age-gate?next=${encodeURIComponent(next)}` as any);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingAge, segmentsKey, navigationState?.key]);

  // Notification taps. Token registration lives in (tabs)/_layout.tsx so it
  // only runs post-auth. Payload → route mapping: lib/notificationRoutes.ts.
  //   Cold start: the tap that launched the app is read once here
  //   (getLastNotificationResponse); the listener isn't guaranteed to see it.
  //   Warm: the listener. Each tap is handled once (by notification id), so a
  //   cold-start tap the listener also reports isn't handled twice.
  // While the app isn't open the target is parked and opened by the effect
  // above, so a launch tap goes through Face ID / session resolve first.
  useEffect(() => {
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (handledNotificationIds.has(id)) return;
      handledNotificationIds.add(id);
      const target = routeForNotification(
        response.notification.request.content.data as Record<string, unknown> | undefined,
      );
      if (!target) return;
      if (isAppOpen()) {
        try { Notifications.clearLastNotificationResponse(); } catch {}
        navigateWhenReady(target);
      } else {
        setPendingRoute(target);
      }
    };
    handle(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [updateShown, setUpdateShown] = useState(false);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <HeyCatchProvider>
      {/* Dark icons by default (most screens are light); dark screens switch
          to light while focused (lib/statusBarTone.ts). */}
      <StatusBar style="dark" />
      {/* Android's screen reader skips the app while the update message is up. */}
      <View style={{ flex: 1 }} importantForAccessibility={updateShown ? 'no-hide-descendants' : 'auto'}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'fade',
          // iPhone: the icon color comes from here (lib/statusBarTone.ts).
          ...statusBarOptions,
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        {/* iPhone: no swipe back from the policy acceptance page. */}
        <Stack.Screen
          name="(onboarding)"
          options={{ gestureEnabled: !(segments[0] === '(onboarding)' && segments[1] === 'acceptance') }}
        />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="legal" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="book/index" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="lines/index" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="lines/chapter" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="lines/discussion" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="submissions/[type]" options={{ animation: 'slide_from_right' }} />
      </Stack>
      </View>
      <UpdatePrompt
        ready={launched && launchUpdateDone}
        onMainScreen={!awaitingAge && MAIN_SCREENS.has(pathname)}
        onShown={setUpdateShown}
      />
      {/* Covers the screen until the age check above has answered. */}
      {awaitingAge && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />}
    </HeyCatchProvider>
  );
}

export default withIAPContext(RootLayout);
