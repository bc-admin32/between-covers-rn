import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { spacing } from '../../lib/theme';

// Footer under a thread's replies while more pages follow. Pages load on their
// own as the member nears the bottom; this is the fallback (short pages, a
// failed load): a spinner while loading, else a tappable "Load more replies"
// (or a retry after a failure).
export function LoadMoreReplies({ hasMore, loading, failed, onPress, tone = 'light', what = 'replies' }: {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onPress: () => void;
  tone?: 'light' | 'dark';
  what?: string;
}) {
  if (!hasMore) return null;
  const color = tone === 'dark' ? '#C4A882' : '#B83255';
  if (loading) {
    return (
      <View style={styles.row}>
        <ActivityIndicator color={color} />
      </View>
    );
  }
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.text, { color }]}>
        {failed ? `Couldn't load more ${what} — tap to retry` : `Load more ${what}`}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, minHeight: 48 },
  text: { fontSize: 13, fontFamily: 'Nunito_600SemiBold' },
});
