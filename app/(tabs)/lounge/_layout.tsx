import { Stack } from 'expo-router';

export default function LoungeLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="thread/index" />
      {/* Notification landing route: redirects at once, so no animation. */}
      <Stack.Screen name="reply/index" options={{ animation: 'none' }} />
      <Stack.Screen name="post/index" options={{ animation: 'none' }} />
      <Stack.Screen name="archive/index" />
      <Stack.Screen name="iris-thoughts/index" />
      <Stack.Screen name="monthly/index" />
      <Stack.Screen name="monthly/submit/index" />
      <Stack.Screen name="monthly/replies/index" />
      <Stack.Screen name="monthly/past/index" />
    </Stack>
  );
}
