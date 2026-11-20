import * as Notifications from 'expo-notifications';

// Where a notification tap (or a Fire OS deepLink) should land, held until the
// app is "open": the launch gate in app/index.tsx (session resolve, Face ID)
// has finished routing AND the user is inside the app, not on login, the age
// gate, a paywall or onboarding. Opening the target any earlier either got
// replaced by the launch routing (the tap was lost) or showed member content
// before Face ID passed.
//
// app/_layout.tsx keeps appOpen in sync with the current route and opens the
// pending target as soon as the app is open; the /lounge/reply route and the
// notification tap handler park targets here while it isn't.

let launchRouted = false;
let appOpen = false;
let pendingRoute: string | null = null;

// Called by app/index.tsx once the launch gate has sent the user somewhere.
export function markLaunchRouted(): void {
  launchRouted = true;
}

export function hasLaunchRouted(): boolean {
  return launchRouted;
}

// Route groups that are not "inside the app" for this purpose. The splash
// (app/index.tsx) has no segments.
const CLOSED_GROUPS = new Set(['(auth)', '(onboarding)']);

export function isAppArea(segments: string[]): boolean {
  return segments.length > 0 && !CLOSED_GROUPS.has(segments[0]);
}

export function setAppOpen(open: boolean): void {
  appOpen = open;
}

export function isAppOpen(): boolean {
  return appOpen;
}

export function setPendingRoute(route: string): void {
  pendingRoute = route;
}

// Takes the pending target (once). Clears the last notification response at
// the same time: it's only cleared when the target is actually opened, so a
// JS reload before then (the launch OTA check can reload) re-reads the tap
// instead of losing it.
export function takePendingRoute(): string | null {
  const route = pendingRoute;
  pendingRoute = null;
  if (route) {
    try { Notifications.clearLastNotificationResponse(); } catch {}
  }
  return route;
}
