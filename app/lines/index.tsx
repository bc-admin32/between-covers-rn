import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FloatingBackButton from '../../components/FloatingBackButton';
import { CaretRight, LockSimple } from '../../components/icons';
import { LINES_TAGLINE } from '../../components/lines/LinesEntryRow';
import BeforeWeBegin from '../../components/lines/BeforeWeBegin';
import HowItWorks from '../../components/lines/HowItWorks';
import { LinesButton, LinesMessage, LinesSuspended, useLinesToast, ui } from '../../components/lines/LinesUI';
import PlaceSheet, { confirmJump } from '../../components/lines/PlaceSheet';
import TapOutSheet from '../../components/lines/TapOutSheet';
import RoomHeader, { RoomPinnedTop } from '../../components/playroom/RoomHeader';
import { asksBeforeJump, chapterCountLine, chapterInSentence, chapterLabel, linesErrorKind, reasonLabel, type LinesChapter, type LinesOn } from '../../lib/lines';
import { reloadLines, savePlace, saveUndoTapOut, useLines } from '../../lib/linesStore';
import { useBookOfMonthKey } from '../../lib/cozyLayout';
import { PR } from '../../lib/playroomPage';
import { useLightStatusBarWhileFocused } from '../../lib/statusBarTone';
import { radius, spacing } from '../../lib/theme';
import { useGuest } from '../../lib/useGuest';

// Between the Lines: the Book of the Month's chapters and the reader's place.
// Last month's book stays open until this month ends.
//   /lines?workId=
export default function LinesScreen() {
  const insets = useSafeAreaInsets();
  useLightStatusBarWhileFocused();
  const { workId = '' } = useLocalSearchParams<{ workId: string }>();
  const { lines, error, refreshing, refresh } = useLines(workId);
  const monthKey = useBookOfMonthKey(workId) ?? 'active';
  const [toast, showToast] = useLinesToast();
  const [sheet, setSheet] = useState<Sheet>(null);
  const showing = error !== 'suspended' && lines?.enabled ? lines : null;

  let content;
  if (error === 'suspended') content = <LinesSuspended />;
  else if (showing) content = <Chapters lines={showing} sheet={sheet} setSheet={setSheet} onToast={showToast} />;
  else if (error) {
    content = <LinesMessage title="Couldn't load the chapters." body="Check your connection and try again." action={{ label: 'Try again', onPress: refresh }} />;
  } else if (lines || !workId) {
    content = <LinesMessage title="Nothing here right now." body="Between the Lines isn't open for this book. Check back with the next Book of the Month." />;
  } else content = <LinesMessage />;

  return (
    <View style={styles.page}>
      <RoomPinnedTop statusBarHeight={insets.top} room="The Lounge" irisFrom="lines" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={PR.rose} />}
      >
        <RoomHeader name="Between the Lines" intro={LINES_TAGLINE} monthKey={monthKey} irisFrom="lines" topPinned below={showing && <HowItWorks wait={sheet !== null} />} />
        {content}
      </ScrollView>
      <FloatingBackButton tone="playroom" />
      {toast}
    </View>
  );
}

// Which bottom sheet is open.
type Sheet = 'progress' | 'tapOut' | null;

function Chapters({ lines, sheet, setSheet, onToast }: {
  lines: LinesOn; sheet: Sheet; setSheet: (sheet: Sheet) => void; onToast: (message: string) => void;
}) {
  const router = useRouter();
  const { isGuest, requireAccount } = useGuest();
  const [busy, setBusy] = useState(false);

  const { book, chapters, finalWord, progress, tappedOut } = lines;
  const placeLabel = chapterLabel(chapters, progress?.chapterId);
  const tappedLabel = chapterLabel(chapters, tappedOut?.chapterId);
  const needsAccount = () => requireAccount('library', { source: 'book_club' });

  const placeSaved = (chapterId: string | null) => {
    const label = chapterLabel(chapters, chapterId);
    onToast(label ? `Last chapter finished: ${label}.` : 'Your place is back at the start.');
  };

  const run = async (action: () => Promise<void>, done: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      done();
    } catch (err) {
      // Turned off, or suspended, since this loaded: show that instead.
      const kind = linesErrorKind(err);
      if (kind !== 'tryAgain') reloadLines(book.workId);
      onToast("That didn't go through. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const openNotes = (id: string) =>
    router.push(`/lines/chapter?workId=${encodeURIComponent(book.workId)}&chapterId=${encodeURIComponent(id)}` as any);

  const openChapter = (c: LinesChapter) => {
    if (!c.locked) { openNotes(c.id); return; }
    if (needsAccount()) return;
    const unlock = () => { run(() => savePlace(book.workId, c.id), () => placeSaved(c.id)); };
    if (asksBeforeJump(chapters, c.id)) { confirmJump(chapters, c, unlock); return; }
    Alert.alert(`Finished ${chapterInSentence(c.label)}?`, 'Setting your place here unlocks every chapter up to it.', [
      { text: 'Not yet', style: 'cancel' },
      { text: "Yes, I've finished it", onPress: unlock },
    ]);
  };

  const undo = () => Alert.alert(
    'Pick this book back up?',
    'Your Tapped Out reason and note will be removed. Your place stays where it is.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Pick it back up', onPress: () => { run(() => saveUndoTapOut(book.workId), () => onToast('Welcome back to the story.')); } },
    ],
  );

  return (
    <>
      <View style={styles.bookCard}>
        <View style={styles.bookRow}>
          {book.coverUrl
            ? <Image source={{ uri: book.coverUrl }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
            : <View style={[styles.cover, styles.coverEmpty]} />}
          <View style={styles.bookText}>
            <Text style={ui.label}>Book of the Month</Text>
            <Text style={styles.bookTitle}>{book.title}</Text>
            {!!book.author && <Text style={ui.hint}>by {book.author}</Text>}
          </View>
        </View>

        {isGuest === true ? (
          <>
            <Text style={ui.hint}>Create an account to set your place, unlock chapters and join in.</Text>
            <LinesButton label="Join in" onPress={needsAccount} />
          </>
        ) : (
          <>
            <Text style={styles.place}>{placeLabel ? `You've finished ${chapterInSentence(placeLabel)}.` : "You haven't set your place yet."}</Text>
            {finalWord && !finalWord.locked && (
              <TouchableOpacity style={styles.finished} onPress={() => openNotes(finalWord.id)} accessibilityRole="button">
                <Text style={styles.finishedText}>You finished! Go to The Final Word</Text>
                <CaretRight size={16} color={PR.rose} weight="bold" />
              </TouchableOpacity>
            )}
            {tappedOut && (
              <View style={styles.tapped}>
                <Text style={styles.tappedText}>
                  You tapped out{tappedLabel ? ` at ${chapterInSentence(tappedLabel)}` : ''} · {reasonLabel(tappedOut.reason)}
                </Text>
                {!!tappedOut.note && <Text style={ui.hint}>{tappedOut.note}</Text>}
              </View>
            )}
            <LinesButton label="Update My Progress" onPress={() => setSheet('progress')} disabled={busy} />
            {tappedOut
              ? <LinesButton label="Pick it back up" tone="outline" onPress={undo} busy={busy} />
              : <LinesButton label="Tapped Out" tone="outline" onPress={() => setSheet('tapOut')} disabled={busy} />}
          </>
        )}
      </View>

      <BeforeWeBegin workId={book.workId} />

      {chapters.map((c) => {
        const countLine = chapterCountLine(c);
        const here = c.id === progress?.chapterId;
        return (
          <TouchableOpacity
            key={c.id}
            style={[styles.row, c.locked && styles.rowLocked, here && styles.rowHere]}
            onPress={() => openChapter(c)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={[c.label, c.locked && 'locked', here && 'last chapter finished', countLine].filter(Boolean).join(', ')}
            accessibilityHint={c.locked ? 'Sets your place here if you have finished it' : 'Opens the notes'}
          >
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>{c.label}</Text>
              {!!countLine && <Text style={styles.rowCount}>{countLine}</Text>}
              {here && <Text style={styles.here}>Last chapter finished</Text>}
            </View>
            {c.locked
              ? <LockSimple size={18} color={PR.body} />
              : <CaretRight size={16} color={PR.rose} weight="bold" />}
          </TouchableOpacity>
        );
      })}

      {finalWord && <FinalWordRow finalWord={finalWord} onOpen={() => openNotes(finalWord.id)} />}

      <PlaceSheet
        visible={sheet === 'progress'}
        lines={lines}
        onClose={() => setSheet(null)}
        onSaved={(id) => { setSheet(null); placeSaved(id); }}
      />
      <TapOutSheet
        visible={sheet === 'tapOut'}
        lines={lines}
        onClose={() => setSheet(null)}
        onSaved={() => { setSheet(null); onToast("You've tapped out. No hard feelings."); }}
      />
    </>
  );
}

const FINAL_WORD_INTRO = "Let's talk about the entire book.";

// Locked, it isn't a button: finishing the last chapter is what opens it.
function FinalWordRow({ finalWord, onOpen }: { finalWord: LinesChapter; onOpen: () => void }) {
  const { label, locked } = finalWord;
  const below = locked ? 'Finish the book to unlock.' : chapterCountLine(finalWord);
  return (
    <TouchableOpacity
      style={[styles.row, locked && styles.rowLocked]}
      onPress={onOpen}
      disabled={locked}
      accessibilityRole="button"
      accessibilityState={{ disabled: locked }}
      accessibilityLabel={[label, locked && 'locked', FINAL_WORD_INTRO, below].filter(Boolean).join(', ')}
      accessibilityHint={locked ? undefined : 'Opens the notes'}
    >
      <View style={styles.rowText}>
        <Text style={styles.finalTitle}>{label}</Text>
        <Text style={styles.rowCount}>{FINAL_WORD_INTRO}</Text>
        {!!below && <Text style={styles.rowCount}>{below}</Text>}
      </View>
      {locked
        ? <LockSimple size={18} color={PR.body} />
        : <CaretRight size={16} color={PR.rose} weight="bold" />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PR.pageBg },
  bookCard: { marginHorizontal: spacing.md, marginBottom: spacing.md, padding: spacing.md, gap: 12, borderRadius: 20, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.card },
  bookRow: { flexDirection: 'row', gap: spacing.md },
  cover: { width: 64, height: 96, borderRadius: 6 },
  coverEmpty: { backgroundColor: PR.coverBg },
  bookText: { flex: 1, justifyContent: 'center' },
  bookTitle: { fontSize: 23, lineHeight: 28, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic' },
  place: { fontSize: 15, color: PR.heading, fontFamily: 'Nunito_700Bold' },
  finished: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.blush },
  finishedText: { flex: 1, fontSize: 15, color: PR.rose, fontFamily: 'Nunito_700Bold' },
  tapped: { gap: 4, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: PR.pinkBorder, backgroundColor: PR.blush },
  tappedText: { fontSize: 14, color: PR.heading, fontFamily: 'Nunito_700Bold' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, marginHorizontal: spacing.md, marginBottom: 8, paddingHorizontal: spacing.md, paddingVertical: 12, borderRadius: radius.md, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.card },
  rowLocked: { backgroundColor: 'transparent' },
  rowHere: { borderColor: PR.rose },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 16, color: PR.heading, fontFamily: 'Nunito_700Bold' },
  finalTitle: { fontSize: 23, lineHeight: 28, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic' },
  rowCount: { fontSize: 13, color: PR.body, fontFamily: 'Nunito_600SemiBold', marginTop: 2 },
  here: { fontSize: 12, color: PR.rose, fontFamily: 'Nunito_700Bold', marginTop: 2 },
});
