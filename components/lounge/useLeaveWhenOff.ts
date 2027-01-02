import { useCallback } from 'react';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';

// For the screens that only exist with replies: when they're off, goes back
// toward the confessions page it came from, or opens `fallback`.
export function useLeaveWhenOff(on: boolean | null, fallback: string) {
  const router = useRouter();
  const navigation = useNavigation();
  useFocusEffect(useCallback(() => {
    if (on !== false) return;
    const routes = navigation.getState()?.routes ?? [];
    if (routes.some((r) => r.name === 'monthly/index') && router.canGoBack()) router.back();
    else router.replace(fallback as any);
  }, [on, fallback, navigation, router]));
}
