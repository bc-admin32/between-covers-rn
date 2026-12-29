import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FloatingBackButton from '../../components/FloatingBackButton';
import { hasAcceptedTerms, TERMS_TITLE, TermsStep } from '../../components/lines/CommunityTerms';
import { LinesButton, LinesMessage, LinesSheet, LinesSuspended, useLinesToast } from '../../components/lines/LinesUI';
import NoteCard from '../../components/lines/NoteCard';
import NoteMenu from '../../components/lines/NoteMenu';
import { useNotes } from '../../components/lines/useNotes';
import WriteNoteSheet from '../../components/lines/WriteNoteSheet';
import { apiErrorMessage } from '../../components/lounge/deletePost';
import { CHAMPAGNE, FONT_CAPS, FONT_SERIF, ROSE_GOLD, WINE } from '../../components/playroom/playroomStyle';
import { PlayRoomStatusStrip } from '../../components/playroom/RoomHeader';
import {
  chapterLabel, FINAL_WORD_ID, linesErrorKind, reactToNote, toggleReaction, type LinesErrorKind, type LinesNote, type LinesTab,
} from '../../lib/lines';
import { useLines } from '../../lib/linesStore';
import { PR } from '../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../lib/statusBarTone';
import { spacing } from '../../lib/theme';
import { useGuest } from '../../lib/useGuest';

const TABS: { key: LinesTab; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'mine', label: 'Mine' },
  { key: 'iris', label: 'Iris' },
];
const EMPTY: Record<LinesTab, { title: string; body: string }> = {
  everyone: { title: 'Quiet in here.', body: 'No notes on this chapter yet. Yours could be the first.' },
  mine: { title: 'Nothing saved yet.', body: 'Private notes live here. Only you can see them.' },
  iris: { title: 'No chapter notes from Iris yet.', body: 'Check back a little later.' },
};

// The Final Word is about the whole book.
const FINAL_EMPTY: typeof EMPTY = {
  ...EMPTY,
  everyone: { title: 'Quiet in here.', body: 'No notes on the whole book yet. Yours could be the first.' },
  iris: { title: 'No notes from Iris yet.', body: 'Check back a little later.' },
};

// One chapter's notes, or The Final Word's: Everyone, Mine and Iris.
//   /lines/chapter?workId=&chapterId=
export default function LinesChapterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const { workId = '', chapterId = '' } = useLocalSearchParams<{ workId: string; chapterId: string }>();
  const { lines } = useLines(workId);
  const { isGuest, requireAccount } = useGuest();
  const [toast, showToast] = useLinesToast();
  const [tab, setTab] = useState<LinesTab>('everyone');
  const { notes, nextKey, loaded, loading, error, reload, loadMore, add, update, remove } = useNotes(workId, chapterId, tab);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<LinesNote | null>(null);
  // A reaction waiting on the community terms.
  const [pendingReaction, setPendingReaction] = useState<{ note: LinesNote; emoji: string } | null>(null);
  // Suspended, locked again or turned off, found out by an action rather than a load.
  const [stopped, setStopped] = useState<LinesErrorKind | null>(null);
  const reacting = useRef(new Set<string>());

  const isFinal = chapterId === FINAL_WORD_ID;
  const label = isFinal
    ? (lines?.enabled && lines.finalWord?.label) || 'The Final Word'
    : (lines?.enabled && chapterLabel(lines.chapters, chapterId)) || 'Chapter notes';
  const bookTitle = lines?.enabled ? lines.book.title : 'Between the Lines';
  const wall = stopped ?? (error === 'suspended' || error === 'locked' || error === 'signedOut' || error === 'off' ? error : null);

  const onFail = useCallback((err: unknown, fallback: string) => {
    const kind = linesErrorKind(err);
    if (kind === 'suspended' || kind === 'locked' || kind === 'off') setStopped(kind);
    else if (kind === 'changed') { reload(); showToast('That note just changed. Here is the latest.'); }
    else showToast(apiErrorMessage(err, fallback));
  }, [reload, showToast]);

  const sendReaction = useCallback(async (note: LinesNote, emoji: string) => {
    if (reacting.current.has(note.noteId)) return;
    reacting.current.add(note.noteId);
    Haptics.selectionAsync().catch(() => {});
    const before = note.reactions;
    update(note.noteId, (n) => ({ ...n, reactions: toggleReaction(n.reactions, emoji) }));
    try {
      const fresh = await reactToNote(workId, note, emoji);
      if (fresh) update(note.noteId, (n) => ({ ...n, reactions: fresh.reactions }));
    } catch (err) {
      update(note.noteId, (n) => ({ ...n, reactions: before }));
      onFail(err, "Couldn't add your reaction. Please try again.");
    } finally {
      reacting.current.delete(note.noteId);
    }
  }, [onFail, update, workId]);

  const onReact = useCallback(async (note: LinesNote, emoji: string) => {
    try {
      if (await hasAcceptedTerms()) sendReaction(note, emoji);
      else setPendingReaction({ note, emoji });
    } catch (err) {
      onFail(err, "Couldn't add your reaction. Please try again.");
    }
  }, [onFail, sendReaction]);

  const onPublished = (note: LinesNote) => {
    const home: LinesTab = note.kind === 'private' ? 'mine' : 'everyone';
    add(home, note);
    setTab(home);
    setWriting(false);
    showToast(note.kind === 'private' ? 'Saved. Only you can see it.' : 'Your note is in.');
  };

  const header = (
    <>
      <View style={styles.band}>
        <Text style={styles.eyebrow}>{bookTitle}</Text>
        <Text style={styles.title} accessibilityRole="header">{label}</Text>
      </View>
      {!wall && (
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.tab, tab === t.key && styles.tabOn]}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.key }}
            >
              <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </>
  );

  let empty;
  if (wall === 'suspended') empty = <LinesSuspended />;
  else if (wall === 'locked') {
    empty = (
      <LinesMessage
        title={isFinal ? 'The Final Word is still locked.' : 'This chapter is still locked.'}
        body={isFinal ? 'Finish the book to unlock.' : "Set your place once you've finished it and the notes will open."}
        action={{ label: 'Back to the chapters', onPress: () => router.replace(`/lines?workId=${encodeURIComponent(workId)}` as any) }}
      />
    );
  } else if (wall === 'off') {
    empty = <LinesMessage title="Nothing here right now." body="Between the Lines isn't open for this book. Check back with the next Book of the Month." />;
  } else if (wall === 'signedOut') {
    empty = (
      <LinesMessage
        title={isGuest ? 'Join to read the notes.' : 'Please sign in again.'}
        body="Chapter notes open once you have an account and set your place."
        action={isGuest ? { label: 'Join in', onPress: () => { requireAccount('library', { source: 'book_club' }); } } : undefined}
      />
    );
  } else if (error && !loaded) {
    empty = <LinesMessage title="Couldn't load these notes." body="Check your connection and try again." action={{ label: 'Try again', onPress: reload }} />;
  } else if (!loaded) empty = <LinesMessage />;
  // Nothing on the pages read so far, but more to come: the footer offers it.
  else if (!nextKey) empty = <LinesMessage {...(isFinal ? FINAL_EMPTY : EMPTY)[tab]} />;

  let footer;
  if (!wall && loaded && loading) footer = <ActivityIndicator style={styles.footer} color={PR.rose} />;
  else if (!wall && loaded && (nextKey || error)) {
    footer = (
      <TouchableOpacity style={styles.footer} onPress={nextKey ? loadMore : reload} accessibilityRole="button">
        <Text style={styles.footerText}>{error ? "Couldn't load more. Tap to try again." : 'Load more notes'}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.page}>
      <PlayRoomStatusStrip height={insets.top} />
      <FlatList
        style={styles.list}
        data={wall ? [] : notes}
        keyExtractor={(n) => n.noteId}
        renderItem={({ item }) => (
          <NoteCard
            note={item}
            onReact={onReact}
            menu={<NoteMenu workId={workId} note={item} onEdit={setEditing} onRemove={remove} onToast={showToast} onFail={onFail} />}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        // After a failed page, wait for a tap rather than retrying on scroll.
        onEndReached={() => { if (!error) loadMore(); }}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => { setStopped(null); reload(); }} tintColor={PR.rose} />}
      />
      {!wall && loaded && tab !== 'iris' && (
        <View style={[styles.bar, { paddingBottom: insets.bottom + 10 }]}>
          <LinesButton label={tab === 'mine' ? 'Write a private note' : 'Write a note'} onPress={() => setWriting(true)} />
        </View>
      )}
      <FloatingBackButton tone="playroom" fallbackHref={`/lines?workId=${encodeURIComponent(workId)}`} />

      <WriteNoteSheet
        visible={writing}
        workId={workId}
        chapterId={chapterId}
        chapterLabel={label}
        startPrivate={tab === 'mine'}
        onClose={() => setWriting(false)}
        onSaved={onPublished}
      />
      {editing && (
        <WriteNoteSheet
          key={editing.noteId}
          visible
          workId={workId}
          chapterId={chapterId}
          chapterLabel={label}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(note) => { update(note.noteId, () => note); setEditing(null); showToast('Note updated.'); }}
        />
      )}
      <LinesSheet visible={!!pendingReaction} title={TERMS_TITLE} onClose={() => setPendingReaction(null)}>
        <TermsStep
          onAccepted={() => {
            const pending = pendingReaction;
            setPendingReaction(null);
            if (pending) sendReaction(pending.note, pending.emoji);
          }}
        />
      </LinesSheet>
      {toast}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PR.pageBg },
  list: { flex: 1 },
  // Room on both sides for the floating back button.
  band: { backgroundColor: WINE, alignItems: 'center', gap: 2, minHeight: 84, justifyContent: 'center', paddingHorizontal: 64, paddingTop: spacing.sm, paddingBottom: spacing.md },
  eyebrow: { fontSize: 13, letterSpacing: 1.5, color: ROSE_GOLD, fontFamily: FONT_CAPS, textAlign: 'center' },
  title: { fontSize: 30, color: CHAMPAGNE, fontFamily: FONT_SERIF, textAlign: 'center' },
  tabs: { flexDirection: 'row', gap: 8, padding: spacing.md },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 4, borderRadius: 22, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.card },
  tabOn: { backgroundColor: PR.rose, borderColor: PR.rose },
  tabText: { fontSize: 14, color: PR.body, fontFamily: 'Nunito_700Bold', textAlign: 'center' },
  tabTextOn: { color: PR.onRose },
  footer: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md },
  footerText: { fontSize: 14, color: PR.rose, fontFamily: 'Nunito_700Bold' },
  bar: { paddingHorizontal: spacing.md, paddingTop: 10, borderTopWidth: 1, borderTopColor: PR.cardBorder, backgroundColor: PR.pageBg },
});
