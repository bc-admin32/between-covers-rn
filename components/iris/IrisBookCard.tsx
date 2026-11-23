import { View, Text, TouchableOpacity, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { CaretRight } from '../icons';
import { spacing, radius } from '../../lib/theme';
import type { IrisBook } from '../../lib/irisBooks';

// One book Iris recommended: a compact row (cover, title, author, chevron)
// under her reply in text chat, and in the voice-mode tray (fixed width there,
// via `style`). The screen decides what a tap does.

export default function IrisBookCard({ book, onPress, style }: {
  book: IrisBook;
  onPress: (book: IrisBook) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, style]}
      activeOpacity={0.85}
      onPress={() => onPress(book)}
      accessibilityRole="button"
      accessibilityLabel={`${book.title}${book.author ? ` by ${book.author}` : ''}. View book`}
    >
      {book.coverUrl ? (
        <Image source={{ uri: book.coverUrl }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
      ) : (
        <View style={[styles.cover, styles.coverEmpty]}><Text style={styles.coverEmptyText}>📖</Text></View>
      )}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>{book.title}</Text>
        {!!book.author && <Text style={styles.author} numberOfLines={1}>{book.author}</Text>}
        <Text style={styles.view}>View book</Text>
      </View>
      <CaretRight size={16} color="#B09A7E" weight="bold" />
    </TouchableOpacity>
  );
}

// The cards for one reply, stacked.
export function IrisBookList({ books, onPress }: { books: IrisBook[]; onPress: (book: IrisBook) => void }) {
  if (books.length === 0) return null;
  return (
    <View style={styles.list}>
      {books.map((b) => <IrisBookCard key={b.workId} book={b} onPress={onPress} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs, marginTop: spacing.xs, alignSelf: 'stretch' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xs,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EDE3D6',
  },
  cover: { width: 44, height: 66, borderRadius: 4, backgroundColor: '#F1E9DF' },
  coverEmpty: { alignItems: 'center', justifyContent: 'center' },
  coverEmptyText: { fontSize: 18 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '600', color: '#0F2A48' },
  author: { fontSize: 12, color: '#6A5969' },
  view: { fontSize: 11, color: '#9B6B9B', fontWeight: '600', marginTop: 2 },
});
