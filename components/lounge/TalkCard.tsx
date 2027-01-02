import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { radius, spacing } from '../../lib/theme';
import { isPast, replyCountText, type Talk, type Who } from '../../lib/confessionModel';
import type { ConfessionSupport } from '../../lib/confessions';
import { timeAgo } from '../../lib/dateUtils';
import { deleteConfession, editConfession } from './confessionActions';
import { confirmDeletePost } from './deletePost';
import { reportTalk } from '../../lib/confessionReplies';
import PostMenu from './PostMenu';
import TalkEditor from './TalkEditor';
import TalkReactions from './TalkReactions';
import WhoAvatar from './WhoAvatar';

const POSTER: Who = { type: 'op', label: 'Original Poster', characterKey: null, userId: null, avatarUrl: null };

export type TalkCardActions = {
  onReact: (talk: Talk, emoji: string) => void;
  onEdited: (talk: Talk, content: string, editedAt: string) => void;
  onDeleted: (talk: Talk, message: string) => void;
  // An edit refused with support: the screen shows it over the page.
  onSupport: (message: string, support: ConfessionSupport) => void;
  onToast: (message: string) => void;
};

// One confession, on the main page, in Past Confessions and above its replies.
// Without onOpen there's no way through to the replies (the replies screen
// itself). Past ones can only be read.
export default function TalkCard({ talk, readOnly = false, canReport = false, actions, onOpen }: {
  talk: Talk; readOnly?: boolean; canReport?: boolean; actions?: TalkCardActions; onOpen?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const past = readOnly || isPast(talk);
  const act = past ? undefined : actions;
  const open = talk.replyState === 'open' && !past;
  // Otherwise there's nothing behind it: no replies, and none can be added.
  const hasThread = talk.kind === 'advice' && (open || talk.replyCount > 0 || (talk.isOwn && !past));
  const link = talk.replyCount > 0
    ? `${replyCountText(talk.replyCount)}${open || past ? '' : ' · closed'}`
    : open ? (talk.isOwn ? 'No replies yet' : 'Be the first to reply') : 'Replies closed';

  const save = async (content: string): Promise<string | null> => {
    const result = await editConfession(talk.promptId, talk.sk, content);
    if (result.kind === 'updated') {
      setEditing(false);
      act?.onEdited(talk, result.content, result.editedAt);
      return null;
    }
    if (result.kind === 'gone') { act?.onDeleted(talk, result.message); return null; }
    if (result.kind === 'rejected' && result.support) { act?.onSupport(result.message, result.support); return null; }
    return result.message;
  };
  const remove = () => confirmDeletePost(async () => {
    const result = await deleteConfession(talk.promptId, talk.sk);
    if (result.removed) act?.onDeleted(talk, result.message);
    else act?.onToast(result.message);
  });

  // Report only, never Block or Hide: blocking could reveal who wrote it.
  const menu = canReport && !talk.isOwn && (
    <PostMenu
      threadId={talk.threadId ?? ''}
      replyId=""
      targetUserId={null}
      displayName="Original Poster"
      isOwn={false}
      onReport={(reason, note) => reportTalk(talk, reason, note)}
      onBlocked={() => {}}
      onToast={(message) => actions?.onToast(message)}
    />
  );

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <WhoAvatar who={POSTER} size={34} />
        <View style={styles.headText}>
          <Text style={styles.who}>Original Poster{talk.isOwn ? ' (you)' : ''}</Text>
          <Text style={styles.time}>{timeAgo(talk.createdAt)}{talk.editedAt ? ' · edited' : ''}</Text>
        </View>
        <View style={[styles.tag, talk.kind === 'advice' && styles.tagAdvice]}>
          <Text style={[styles.tagText, talk.kind === 'advice' && styles.tagTextAdvice]}>
            {talk.kind === 'advice' ? 'Advice welcome' : 'Just venting'}
          </Text>
        </View>
      </View>

      {editing && act ? (
        <TalkEditor initial={talk.content} onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <Text style={styles.text}>{talk.content}</Text>
          <View style={styles.gap} />
          <TalkReactions reactions={talk.reactions} onReact={act && ((emoji) => act.onReact(talk, emoji))} after={menu} />
          {act && talk.isOwn && (talk.canEdit || talk.canDelete) && (
            <View style={styles.own}>
              {talk.canEdit && (
                <TouchableOpacity style={styles.ownButton} onPress={() => setEditing(true)} accessibilityRole="button">
                  <Text style={styles.ownText}>Edit</Text>
                </TouchableOpacity>
              )}
              {talk.canDelete && (
                <TouchableOpacity style={styles.ownButton} onPress={remove} accessibilityRole="button">
                  <Text style={styles.ownText}>Delete</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </>
      )}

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
  gap: { height: 12 },
  own: { flexDirection: 'row', gap: spacing.md, marginTop: 4, marginBottom: -8 },
  ownButton: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  ownText: { fontSize: 14, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
  open: { minHeight: 44, justifyContent: 'center', marginTop: 12, marginBottom: -8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  openText: { fontSize: 15, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
});
