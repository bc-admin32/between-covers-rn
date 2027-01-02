import { useEffect } from 'react';
import { BackHandler, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { linkDetail, type ConfessionSupport, type SupportLink } from '../../lib/confessions';
import { radius, spacing } from '../../lib/theme';

// Shown instead of the page when the server answers a confession (or an edit)
// with support. The words are the server's. It isn't a route of its own, and
// nothing here is logged or sent to analytics. Done goes back to what they
// wrote, which the screen still holds.
function SupportButton({ item, quiet = false }: { item: SupportLink; quiet?: boolean }) {
  const detail = linkDetail(item);
  return (
    <TouchableOpacity
      style={[styles.button, quiet && styles.buttonQuiet]}
      // Some tablets can't call or text: the number stays readable, no error.
      onPress={() => { Linking.openURL(item.url).catch(() => {}); }}
      accessibilityRole={/^https:/i.test(item.url) ? 'link' : 'button'}
      accessibilityLabel={detail ? `${item.label}, ${detail}` : item.label}
    >
      <Text style={[styles.label, quiet && styles.labelQuiet]}>{item.label}</Text>
      {!!detail && <Text style={[styles.detail, quiet && styles.labelQuiet]}>{detail}</Text>}
    </TouchableOpacity>
  );
}

export default function ConfessionSupportView({ message, support, onDone }: {
  message: string | null; support: ConfessionSupport; onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Android's Back does what Done does.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onDone(); return true; });
    return () => sub.remove();
  }, [onDone]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} persistentScrollbar>
        {!!message && <Text style={styles.message} selectable accessibilityLiveRegion="polite">{message}</Text>}
        {!!support.countryName && <Text style={styles.country} accessibilityRole="header">{support.countryName}</Text>}
        {support.actions.map((a) => <SupportButton key={`${a.label}|${a.url}`} item={a} />)}
        {support.emergency && <SupportButton item={support.emergency} />}
        {support.moreHelp && <SupportButton item={support.moreHelp} quiet />}
      </ScrollView>
      <View style={styles.footer}>
        <TouchableOpacity style={styles.done} onPress={onDone} accessibilityRole="button">
          <Text style={styles.doneText}>Done</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// On the navy page: ivory text 16:1, gold 7.5:1; navy on the gold buttons 7.5:1.
const NAVY = '#1A1A2E';
const IVORY = '#FDFAF6';
const GOLD = '#C4A882';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NAVY },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.lg, gap: 12, width: '100%', maxWidth: 600, alignSelf: 'center' },
  message: { fontSize: 16, lineHeight: 25, color: IVORY, fontFamily: 'Nunito_400Regular', marginBottom: spacing.sm },
  country: { fontSize: 15, color: GOLD, fontFamily: 'Nunito_700Bold' },
  button: { minHeight: 56, borderRadius: radius.lg, backgroundColor: GOLD, paddingHorizontal: spacing.md, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  buttonQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: GOLD },
  label: { fontSize: 17, lineHeight: 23, color: NAVY, fontFamily: 'Nunito_700Bold', textAlign: 'center' },
  labelQuiet: { color: IVORY },
  detail: { fontSize: 16, lineHeight: 22, color: NAVY, fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, width: '100%', maxWidth: 600, alignSelf: 'center' },
  done: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 16, color: IVORY, fontFamily: 'Nunito_700Bold', textDecorationLine: 'underline' },
});
