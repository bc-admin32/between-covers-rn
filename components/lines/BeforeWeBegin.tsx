import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { communityReadQuery, useCommunityRead } from '../../lib/communityRead';
import { withoutBold } from '../../lib/plainText';
import { PR } from '../../lib/playroomPage';
import { radius, spacing } from '../../lib/theme';
import { useGuest } from '../../lib/useGuest';
import { CaretRight } from '../icons';
import { hasAcceptedTerms, TERMS_TITLE, TermsStep } from './CommunityTerms';
import { LinesSheet, ui } from './LinesUI';

// The way into the month's Community Read discussion, above the first chapter.
// Never locked. Shows Iris's opening post only, never a reply.
export default function BeforeWeBegin({ workId }: { workId: string }) {
  const router = useRouter();
  const read = useCommunityRead(workId);
  const { isGuest } = useGuest();
  const [askTerms, setAskTerms] = useState(false);
  if (!read) return null;

  const go = () => router.push(`/lines/discussion?${communityReadQuery(read)}` as any);
  // The Lounge asks for its terms before its discussions; a reader who came
  // from the book's page hasn't been through it.
  const open = async () => {
    if (isGuest !== true && !(await hasAcceptedTerms().catch(() => true))) setAskTerms(true);
    else go();
  };

  const opening = withoutBold(read.body ?? '').replace(/\s+/g, ' ').trim();
  // Screen readers get about what the two lines show, not the whole post.
  const spoken = opening.length > 140 ? `${opening.slice(0, opening.lastIndexOf(' ', 140))}…` : opening;
  const action = read.isOpen ? 'Join the conversation' : 'Read the conversation';
  return (
    <>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`Before We Begin. A note from Iris. ${spoken} Spoiler-free, please. ${action}`}
      >
        <View style={styles.text}>
          <Text style={[ui.label, styles.label]}>A note from Iris</Text>
          <Text style={styles.title}>Before We Begin</Text>
          {!!opening && <Text style={styles.opening} numberOfLines={2}>{opening}</Text>}
          <Text style={styles.ask}>Spoiler-free, please</Text>
          <Text style={styles.action}>{action}</Text>
        </View>
        <CaretRight size={16} color={PR.rose} weight="bold" />
      </TouchableOpacity>
      {/* Let the sheet finish closing before the discussion slides in. */}
      <LinesSheet visible={askTerms} title={TERMS_TITLE} onClose={() => setAskTerms(false)}>
        <TermsStep onAccepted={() => { setAskTerms(false); setTimeout(go, 300); }} />
      </LinesSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: spacing.md, marginBottom: 8, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.blush },
  text: { flex: 1 },
  label: { marginTop: 0 },
  title: { fontSize: 23, lineHeight: 28, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic', marginTop: 2 },
  opening: { fontSize: 14, lineHeight: 20, color: PR.bodyStrong, fontFamily: 'Nunito_400Regular', marginTop: 4 },
  ask: { fontSize: 13, color: PR.heading, fontFamily: 'Nunito_700Bold', marginTop: 8 },
  action: { fontSize: 14, color: PR.rose, fontFamily: 'Nunito_700Bold', marginTop: 4 },
});
