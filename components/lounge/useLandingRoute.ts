import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { hasLaunchRouted, isAppOpen, setPendingRoute } from '../../lib/pendingNav';

// For the landing routes notifications open (lounge/reply, lounge/post): goes
// to `target`, by way of the launch gate if the app isn't open yet.
export function useLandingRoute(target: string) {
  const router = useRouter();
  useEffect(() => {
    if (isAppOpen()) {
      router.replace(target as any);
      return;
    }

    setPendingRoute(target);
    if (!hasLaunchRouted()) {
      // Cold start straight into this route: run the launch gate first.
      router.replace('/' as any);
    } else if (router.canGoBack()) {
      // Opened over login / age gate / paywall: stay there.
      router.back();
    } else {
      router.replace('/(auth)/login' as any);
    }
    // Runs once per mount; the params can't change for these screens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
