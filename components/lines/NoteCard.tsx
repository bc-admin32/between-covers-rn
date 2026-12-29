import { memo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { reasonLabel, type LinesNote } from '../../lib/lines';
import { IRIS_AVATAR } from '../../lib/irisAvatar';
import { IRIS_HEADER_AI_LINE } from '../../lib/irisAiNotice';
import { PR } from '../../lib/playroomPage';
import { radius, spacing } from '../../lib/theme';
import { EmojiTray } from '../lounge/EmojiTray';
import { OptimizedImage } from '../OptimizedImage';

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / (60 * 24))}d ago`;
}

function Face({ note, name }: { note: LinesNote; name: string }) {
  if (note.kind === 'iris') return <Image source={{ uri: IRIS_AVATAR }} style={styles.face} contentFit="cover" cachePolicy="memory-disk" />;
  if (note.avatarUrl) return <OptimizedImage uri={note.avatarUrl} style={styles.face} />;
  return (
    <View style={[styles.face, styles.faceEmpty]}>
      <Text style={styles.initial} maxFontSizeMultiplier={1.2}>{Array.from(name)[0]?.toUpperCase()}</Text>
    </View>
  );
}

function NoteCard({ note, menu, onReact }: {
  note: LinesNote; menu: ReactNode; onReact: (note: LinesNote, emoji: string) => void;
}) {
  const [trayOpen, setTrayOpen] = useState(false);
  const isIris = note.kind === 'iris';
  const isPrivate = note.kind === 'private';
  const name = isIris ? 'Iris' : note.isOwn ? 'You' : note.displayName ?? 'Reader';
  const when = [timeAgo(note.createdAt), note.editedAt ? 'edited' : ''].filter(Boolean).join(' · ');

  return (
    <View style={[styles.card, isIris && styles.irisCard]}>
      <View style={styles.top}>
        <View style={styles.who} accessible accessibilityLabel={[name, isIris && IRIS_HEADER_AI_LINE, isPrivate && 'Only you can see this', when].filter(Boolean).join('. ')}>
          <Face note={note} name={name} />
          <View style={styles.names}>
            <Text style={styles.name}>{name}</Text>
            {/* Iris's notes always say so. */}
            {isIris && <Text style={styles.ai}>{IRIS_HEADER_AI_LINE}</Text>}
            <Text style={styles.when}>{isPrivate ? `Only you · ${when}` : when}</Text>
          </View>
        </View>
        {menu}
      </View>

      {note.kind === 'tappedOut' && (
        <View style={styles.tapped}>
          <Text style={styles.tappedText}>Tapped out · {reasonLabel(note.reason)}</Text>
        </View>
      )}
      {!!note.body && <Text style={styles.body} selectable>{note.body}</Text>}

      {!isPrivate && (
        <View style={styles.reactions}>
          {note.reactions.map((r) => (
            <TouchableOpacity
              key={r.emoji}
              style={[styles.chip, r.reactedByMe && styles.chipMine]}
              onPress={() => onReact(note, r.emoji)}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`${r.emoji}, ${r.count}`}
              accessibilityState={{ selected: r.reactedByMe }}
              accessibilityHint={r.reactedByMe ? 'Removes your reaction' : 'Adds your reaction'}
            >
              <Text style={[styles.chipText, r.reactedByMe && styles.chipTextMine]}>{r.emoji} {r.count}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.chip}
            onPress={() => setTrayOpen((v) => !v)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            accessibilityState={{ expanded: trayOpen }}
          >
            <Text style={styles.chipText}>React</Text>
          </TouchableOpacity>
        </View>
      )}
      {trayOpen && <EmojiTray style={styles.tray} onPick={(emoji) => { setTrayOpen(false); onReact(note, emoji); }} />}
    </View>
  );
}

export default memo(NoteCard);

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.md, marginBottom: 12, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.card },
  irisCard: { borderColor: PR.pinkBorder, backgroundColor: PR.blush },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  face: { width: 36, height: 36, borderRadius: 18 },
  faceEmpty: { backgroundColor: PR.rose, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 14, color: PR.onRose, fontFamily: 'Nunito_700Bold' },
  names: { flex: 1 },
  name: { fontSize: 15, color: PR.heading, fontFamily: 'Nunito_700Bold' },
  ai: { fontSize: 12, color: PR.bodyStrong, fontFamily: 'Nunito_700Bold' },
  when: { fontSize: 12, color: PR.bodyStrong, fontFamily: 'Nunito_400Regular' },
  tapped: { alignSelf: 'flex-start', marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.blush, paddingHorizontal: 12, paddingVertical: 5 },
  tappedText: { fontSize: 13, color: PR.heading, fontFamily: 'Nunito_700Bold' },
  body: { fontSize: 15, lineHeight: 22, color: PR.heading, fontFamily: 'Nunito_400Regular', marginTop: 10 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { minHeight: 32, justifyContent: 'center', borderRadius: 16, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.white, paddingHorizontal: 12, paddingVertical: 4 },
  chipMine: { borderColor: PR.rose, backgroundColor: 'rgba(184,50,85,0.08)' },
  chipText: { fontSize: 13, color: PR.bodyStrong, fontFamily: 'Nunito_600SemiBold' },
  chipTextMine: { color: '#9A2445', fontFamily: 'Nunito_700Bold' },
  tray: { marginTop: 10, padding: spacing.sm, borderRadius: radius.md, backgroundColor: PR.pageBg },
});
