import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { fetchStoreVersion, UpdateMessage } from '../components/UpdatePrompt';
import { apiGet } from '../lib/api';
import type { UpdatePromptInfo } from '../lib/appVersion';
import { hasLaunchRouted } from '../lib/pendingNav';
import { PR } from '../lib/playroomPage';
import { getStore } from '../lib/storeLinks';

// Staff only: the "Update available" message on your own phone, whatever the
// versions say. Opened from a link on the admin's App versions page
// (com.betweencovers.app://update-preview, ?required=1 for the emergency one).
// Anyone else lands on the app's own first screen. Nothing is saved.
export default function UpdatePreview() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { required } = useLocalSearchParams<{ required?: string }>();
  const [store] = useState(getStore);
  const [info, setInfo] = useState<UpdatePromptInfo | null>(null);

  const leave = () => {
    // Opened by the link with nothing underneath: start the app the usual way.
    if (hasLaunchRouted() && router.canGoBack()) router.back();
    else router.replace('/');
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = await apiGet<{ isStaff?: boolean }>('/profile').catch(() => null);
      if (cancelled) return;
      if (!store || profile?.isStaff !== true) { leave(); return; }
      const answer = await fetchStoreVersion(store).catch(() => null) as { message?: unknown } | null;
      const message = typeof answer?.message === 'string' && answer.message.trim() ? answer.message.trim() : null;
      if (!cancelled) setInfo({ version: 'preview', required: required === '1', message });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.page}>
      {info && store
        ? <UpdateMessage info={info} store={store} onNotNow={leave} onClose={leave} />
        : <ActivityIndicator color={PR.rose} />}
      {/* The emergency message has no way out of its own. */}
      {info && (
        <TouchableOpacity style={[styles.close, { top: insets.top + 8 }]} onPress={leave} accessibilityRole="button">
          <Text style={styles.closeText}>Preview only. Close</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PR.pageBg, justifyContent: 'center' },
  close: { position: 'absolute', alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 999, backgroundColor: PR.white },
  closeText: { fontSize: 14, color: PR.heading, fontFamily: 'Nunito_700Bold' },
});
