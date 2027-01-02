import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { radius, spacing } from '../../lib/theme';
import type { TalkReply } from '../../lib/confessionModel';
import { MAX_REPLY } from '../../lib/confessionReplies';
import { draftFor, keepDraft } from '../../lib/repliesSwitch';
import { timeAgo } from '../../lib/dateUtils';
import type { HideResult } from './deletePost';
import PostMenu from './PostMenu';
import ReplyArrow from './ReplyArrow';
import TalkEditor from './TalkEditor';
import TalkReactions from './TalkReactions';
import WhoAvatar from './WhoAvatar';

// One reply. Each action is offered only when its handler is passed.
export default function TalkReplyRow({ reply, threadId, onReplyTo, onReact, onSave, onDelete, onHide, onHidden, onBlocked, onToast }: {
  reply: TalkReply;
  // For reports; without it there's no menu.
  threadId: string | null;
  onReplyTo?: () => void;
  onReact?: (emoji: string) => void;
  // Resolves to an error to show, or null when it's done.
  onSave?: (text: string) => Promise<string | null>;
  onDelete?: () => void;
  onHide?: () => Promise<HideResult>;
  onHidden: () => void;
  onBlocked: (userId: string) => void;
  onToast: (message: string) => void;
}) {
  const { author, replyTo } = reply;
  const canEdit = reply.canEdit && !!onSave;
  // An edit that was cut off when replies were turned off.
  const draft = draftFor(reply.replyId);
  const [editing, setEditing] = useState(canEdit && !!draft);
  const canDelete = reply.canDelete && !!onDelete;
  const hasActions = !!onReplyTo || canEdit || canDelete;
  // Report, hide, block: after Reply, or else beside React, or else (a past
  // confession) at the reply's right edge.
  const menu = !reply.isOwn && !!threadId && (
    <PostMenu
      threadId={threadId}
      replyId={reply.replyId}
      // Only members who chose their own name can be blocked.
      targetUserId={author.type === 'member' ? author.userId : null}
      displayName={author.label}
      isOwn={false}
      onHide={onHide}
      onHidden={onHidden}
      onBlocked={onBlocked}
      onToast={onToast}
    />
  );

  return (
    <View style={styles.row}>
      <WhoAvatar who={author} size={34} />
      <View style={styles.main}>
        <View style={styles.bubble}>
          <View style={styles.headRow}>
            <Text style={styles.head}>
              <Text style={[styles.who, author.type === 'op' && styles.op]}>{author.label}</Text>
              {reply.isOwn ? ' (you)' : ''}  {timeAgo(reply.createdAt)}{reply.editedAt ? ' · edited' : ''}
            </Text>
            {!hasActions && !onReact && menu}
          </View>
          {replyTo && (
            <View style={styles.quote}>
              <ReplyArrow size={13} lineHeight={19} />
              <Text style={styles.quoteText} numberOfLines={2}>
                {replyTo.kind === 'deleted' ? 'deleted comment' : replyTo.kind === 'hidden' ? 'hidden comment'
                  : <><Text style={styles.quoteWho}>{replyTo.label}</Text>  {replyTo.snippet}</>}
              </Text>
            </View>
          )}
          {editing && onSave ? (
            <TalkEditor
              initial={draft ?? reply.body}
              maxLength={MAX_REPLY}
              onCancel={() => { keepDraft(reply.replyId, null); setEditing(false); }}
              onSave={async (text) => {
                const error = await onSave(text);
                if (error === null) setEditing(false);
                return error;
              }}
            />
          ) : <Text style={styles.text}>{reply.body}</Text>}
        </View>

        {!editing && (
          <>
            <View style={styles.reactions}><TalkReactions reactions={reply.reactions} onReact={onReact} after={!hasActions && !!onReact && menu} /></View>
            {hasActions && (
              <View style={styles.actions}>
                {onReplyTo && <Action label="Reply" onPress={onReplyTo} hint={`Reply to ${author.label}`} />}
                {canEdit && <Action label="Edit" onPress={() => setEditing(true)} />}
                {canDelete && <Action label="Delete" onPress={onDelete!} />}
                {menu}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

function Action({ label, onPress, hint }: { label: string; onPress: () => void; hint?: string }) {
  return (
    <TouchableOpacity style={styles.action} onPress={onPress} accessibilityRole="button" accessibilityLabel={hint ?? label}>
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  main: { flex: 1 },
  bubble: { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.lg, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  head: { flex: 1, fontSize: 12, lineHeight: 18, color: 'rgba(253,250,246,0.65)', fontFamily: 'Nunito_400Regular' },
  who: { fontSize: 14, color: '#FDFAF6', fontFamily: 'Nunito_700Bold' },
  op: { color: '#C4A882' },
  quoteText: { flex: 1, fontSize: 13, lineHeight: 19, color: 'rgba(253,250,246,0.75)', fontFamily: 'Nunito_400Regular' },
  quote: { flexDirection: 'row', gap: 4, borderLeftWidth: 2, borderLeftColor: '#C4A882', paddingLeft: spacing.sm, marginVertical: 4 },
  quoteWho: { fontFamily: 'Nunito_700Bold' },
  text: { fontSize: 15, lineHeight: 22, color: '#FDFAF6', fontFamily: 'Nunito_400Regular', marginTop: 2 },
  reactions: { marginTop: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: 4 },
  action: { minHeight: 40, minWidth: 36, justifyContent: 'center' },
  actionText: { fontSize: 14, color: '#C4A882', fontFamily: 'Nunito_600SemiBold' },
});
