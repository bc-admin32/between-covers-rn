import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ThreadScreen from '../(tabs)/lounge/thread';
import { PR } from '../../lib/playroomPage';

// The Lounge's discussion screen, opened from Between the Lines: the same
// thread, with Back returning to the chapters. The Lounge's own route is inside
// the tabs, and opening it from here would start a second set of tabs.
//   /lines/discussion?<communityReadQuery>
export default function LinesDiscussionScreen() {
  const insets = useSafeAreaInsets();
  // The tab bar isn't here to keep the reply box off the bottom edge.
  return (
    <View style={[styles.page, { paddingBottom: insets.bottom }]}>
      <ThreadScreen />
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: PR.pageBg } });
