import { useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity,
  StyleSheet, ActivityIndicator, Linking,
} from 'react-native';
import { CaretLeft } from '../../components/icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { spacing } from '../../lib/theme';
import { POLICY_URLS, policyDocFromName, policyDocFromUrl } from '../../lib/policyDocs';

export default function LegalDocumentScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const params  = useLocalSearchParams<{ doc?: string }>();
  // react-native-webview 14 types WebView as class WebView<P = undefined>
  // with props WebViewProps & P; under TypeScript 6 that default collapses
  // to never, so the extra-props generic is given explicitly.
  const webViewRef = useRef<WebView<object>>(null);

  const doc = policyDocFromName(params.doc);
  const url = doc ? POLICY_URLS[doc] : undefined;

  const handleShouldStartLoadWithRequest = useCallback((request: any) => {
    const reqUrl: string = request.url;
    // The document itself, and its own contents links (#s4).
    if (reqUrl.split('#')[0] === url) return true;
    // Links to a policy open here, not in the browser: leaving the app can
    // get it closed in the background, which loses a new member's place. Back
    // returns to the policy the link was in.
    const linked = policyDocFromUrl(reqUrl);
    if (linked) {
      if (linked !== doc) router.push(`/legal/document?doc=${linked}` as any);
      return false;
    }
    if (reqUrl.startsWith('mailto:') || reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) {
      Linking.openURL(reqUrl).catch(() => {});
      return false;
    }
    return false;
  }, [url, doc, router]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <CaretLeft size={20} color="#0F2A48" weight="bold" />
        </TouchableOpacity>
      </View>

      {!url ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>Document not found.</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.goBackText}>← Go Back</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <WebView<object>
          ref={webViewRef}
          source={{ uri: url }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color="#0F2A48" />
            </View>
          )}
          style={styles.webView}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1, backgroundColor: '#F0EDE4' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15,42,72,0.1)',
    backgroundColor: '#F0EDE4',
  },
  backButton: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(15,42,72,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
  webView:        { flex: 1, backgroundColor: '#F0EDE4' },
  loadingOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0EDE4' },
  center:         { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  errorText:      { fontSize: 14, color: '#9c8f7e', textAlign: 'center' },
  goBackText:     { fontSize: 13, color: '#6B9AB8', textDecorationLine: 'underline' },
});
