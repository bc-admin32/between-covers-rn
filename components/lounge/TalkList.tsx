import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { refreshFirstPage, toggleTalkReaction, type Talk } from '../../lib/confessionModel';
import { listTalks, reactToTalk, repliesOffMessage } from '../../lib/confessionReplies';
import { turnRepliesOff } from '../../lib/repliesSwitch';
import { talkRoute } from '../../lib/notificationRoutes';
import { spacing } from '../../lib/theme';
import { useGuest } from '../../lib/useGuest';
import { LoadMoreReplies } from './LoadMoreReplies';
import TalkCard, { type TalkCardActions } from './TalkCard';
import { useAutoLoad } from './useThreadReplies';

// A page with nothing to show (all hidden) is followed by the next, up to this.
const EMPTY_PAGE_MAX = 5;

// The confessions, a page at a time: the main page, or Past Confessions.
export default function TalkList({ view, onSupport, onToast }: {
  view: 'current' | 'past';
} & Pick<TalkCardActions, 'onSupport' | 'onToast'>) {
  const router = useRouter();
  const { isGuest, requireAccount } = useGuest();
  const [talks, setTalks] = useState<Talk[] | null>(null);
  const [nextKey, setNextKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const pages = useRef(0);
  const busy = useRef(false);

  const readFrom = useCallback(async (start: string | null) => {
    let page = await listTalks(view, start);
    for (let i = 1; !page.talks.length && page.nextKey && i < EMPTY_PAGE_MAX; i++) page = await listTalks(view, page.nextKey);
    return page;
  }, [view]);

  // On opening, and again on coming back from a confession.
  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const page = await readFrom(null);
      const more = pages.current > 1;
      setTalks((shown) => refreshFirstPage(shown ?? [], page.talks, more));
      if (!more) { pages.current = 1; setNextKey(page.nextKey); }
      setFailed(false);
    } catch {
      // Keeps what's on screen; the message shows only when nothing is.
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [readFrom]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const loadMore = useCallback(async (): Promise<boolean> => {
    if (busy.current || !nextKey) return false;
    busy.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await readFrom(nextKey);
      pages.current += 1;
      setTalks((shown) => {
        const have = new Set((shown ?? []).map((t) => t.sk));
        return [...(shown ?? []), ...page.talks.filter((t) => !have.has(t.sk))];
      });
      setNextKey(page.nextKey);
      return true;
    } catch {
      setMoreFailed(true);
      return false;
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [nextKey, readFrom]);
  const autoLoad = useAutoLoad(!!nextKey && !moreFailed, loadMore);

  const change = (sk: string, edit: (t: Talk) => Talk) =>
    setTalks((prev) => prev?.map((t) => (t.sk === sk ? edit(t) : t)) ?? prev);
  const actions: TalkCardActions = {
    onSupport, onToast,
    onReact: (talk, emoji) => {
      if (requireAccount('react', { source: 'confession' })) return;
      const toggle = () => change(talk.sk, (t) => ({ ...t, reactions: toggleTalkReaction(t.reactions, emoji) }));
      toggle();
      reactToTalk(talk.sk, emoji).catch((err) => {
        toggle();
        const off = repliesOffMessage(err);
        if (off) turnRepliesOff(off);
      });
    },
    onEdited: (talk, content, editedAt) => change(talk.sk, (t) => ({ ...t, content, editedAt })),
    onDeleted: (talk, message) => {
      setTalks((prev) => prev?.filter((t) => t.sk !== talk.sk) ?? prev);
      onToast(message);
    },
  };
  const open = (talk: Talk) => {
    const href = talkRoute({ promptId: talk.promptId, submissionSk: talk.sk });
    // Guests see the confessions, not the replies.
    if (requireAccount('reply', { source: 'confession', returnTo: href })) return;
    router.push(href as any);
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" {...autoLoad}>
      {view === 'past' ? (
        <Text style={styles.note}>Confessions move here after a week and stay for 30 days. You can read them, but not react or reply.</Text>
      ) : isGuest === false && (
        <TouchableOpacity style={styles.past} onPress={() => router.push('/(tabs)/lounge/monthly/past' as any)} accessibilityRole="button">
          <Text style={styles.pastText}>Past Confessions  →</Text>
        </TouchableOpacity>
      )}
      {!talks ? (
        failed ? (
          <TouchableOpacity style={styles.retry} onPress={() => { setFailed(false); refresh(); }} accessibilityRole="button">
            <Text style={styles.pastText}>Couldn't load the confessions. Tap to try again.</Text>
          </TouchableOpacity>
        ) : <ActivityIndicator color="#C4A882" style={styles.spinner} />
      ) : talks.length === 0 && !nextKey ? (
        <Text style={styles.note}>{view === 'past' ? 'Nothing here yet.' : 'No confessions yet. Be the first!'}</Text>
      ) : talks.map((t) => (
        <TalkCard key={t.sk} talk={t} readOnly={view === 'past'} canReport={isGuest === false} actions={actions} onOpen={() => open(t)} />
      ))}
      {talks && <LoadMoreReplies hasMore={!!nextKey} loading={loadingMore} failed={moreFailed} onPress={loadMore} tone="dark" what="confessions" />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: 12 },
  note: { fontSize: 15, lineHeight: 22, color: 'rgba(253,250,246,0.8)', fontFamily: 'Nunito_400Regular' },
  past: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(196,168,130,0.5)', paddingHorizontal: spacing.md },
  pastText: { fontSize: 15, lineHeight: 22, color: '#C4A882', fontFamily: 'Nunito_700Bold' },
  retry: { minHeight: 44, justifyContent: 'center' },
  spinner: { marginTop: spacing.xl },
});
