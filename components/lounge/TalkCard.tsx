import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { radius, spacing } from '../../lib/theme';
import { replyCountText, type Talk, type Who } from '../../lib/confessionReplies';
import { timeAgo } from '../../lib/dateUtils';
import { EmojiTray } from './EmojiTray';
import WhoAvatar from './WhoAvatar';

const POSTER: Who = { kind: 'poster' };

// One confession, on the main page, in Past Confessions and above its replies.
// Without onReact the reactions are only shown; without onOpen there's no way
// through to the replies (the replies screen itself).
export default function TalkCard({ talk, onReact, onOpen }: {
  talk: Talk; onReact?: (emoji: string) => void; onOpen?: () => void;
}) {
  const [tray, setTray] = useState(false);
  const pick = (emoji: string) => { setTray(false); onReact?.(emoji); };
  const canReply = talk.adviceWelcome && talk.repliesOpen && !talk.past;
  // Nothing behind it: no replies, and none can be added.
  const hasThread = talk.adviceWelcome && (canReply || talk.replyCount > 0 || talk.isMine);
  const link = talk.replyCount > 0
    ? `${replyCountText(talk.replyCount)}${canReply || talk.past ? '' : ' · closed'}`
    : canReply ? (talk.isMine ? 'No replies yet' : 'Be the first to reply') : 'Replies closed';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <WhoAvatar who={POSTER} size={34} />
        <View style={styles.headText}>
          <Text style={styles.who}>Original Poster{talk.isMine ? ' (you)' : ''}</Text>
          <Text style={styles.time}>{timeAgo(talk.createdAt)}</Text>
        </View>
        <View style={[styles.tag, talk.adviceWelcome && styles.tagAdvice]}>
          <Text style={[styles.tagText, talk.adviceWelcome && styles.tagTextAdvice]}>
            {talk.adviceWelcome ? 'Advice welcome' : 'Just venting'}
          </Text>
        </View>
      </View>

      <Text style={styles.text}>{talk.text}</Text>

      <View style={styles.reactions}>
        {talk.reactions.map((r) => (
          <TouchableOpacity
            key={r.emoji}
            style={[styles.reaction, r.reactedByMe && styles.reactionMine]}
            onPress={() => pick(r.emoji)}
            disabled={!onReact}
            accessibilityRole={onReact ? 'button' : 'text'}
            accessibilityLabel={`${r.emoji} ${r.count}`}
            accessibilityState={onReact ? { selected: r.reactedByMe } : undefined}
          >
            <Text style={styles.reactionText}>{r.emoji} {r.count}</Text>
          </TouchableOpacity>
        ))}
        {onReact && (
          <TouchableOpacity
            style={[styles.reaction, styles.react]}
            onPress={() => setTray((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: tray }}
          >
            <Text style={styles.reactText}>React</Text>
          </TouchableOpacity>
        )}
      </View>
      {tray && <EmojiTray onPick={pick} style={styles.tray} />}

      {onOpen && hasThread && (
        <TouchableOpacity style={styles.open} onPress={onOpen} accessibilityRole="button">
          <Text style={styles.openText}>{link}  →</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// On the card (navy with a little white, about #25253A): ivory 14:1, gold 6:1.
const styles = StyleSheet.create({
  card: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, marginBottom: 12 },
  headText: { flexGrow: 1 },
  who: { fontSize: 14, lineHeight: 19, color: '#FDFAF6', fontFamily: 'Nunito_700Bold' },
  time: { fontSize: 12, lineHeight: 17, color: 'rgba(253,250,246,0.65)', fontFamily: 'Nunito_400Regular' },
  tag: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(253,250,246,0.3)', paddingHorizontal: 10, paddingVertical: 3 },
  tagAdvice: { borderColor: '#C4A882' },
  tagText: { fontSize: 12, lineHeight: 17, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_600SemiBold' },
  tagTextAdvice: { color: '#C4A882' },
  text: { fontSize: 16, lineHeight: 24, color: '#FDFAF6', fontFamily: 'Nunito_400Regular_Italic' },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: 12 },
  reaction: { minHeight: 34, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'transparent' },
  reactionMine: { backgroundColor: 'rgba(184,50,85,0.35)', borderColor: '#F5A3BC' },
  reactionText: { fontSize: 14, color: '#FDFAF6', fontFamily: 'Nunito_600SemiBold' },
  react: { backgroundColor: 'transparent', borderColor: 'rgba(196,168,130,0.5)' },
  reactText: { fontSize: 14, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  tray: { marginTop: spacing.sm },
  open: { minHeight: 44, justifyContent: 'center', marginTop: 12, marginBottom: -8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  openText: { fontSize: 15, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
});
