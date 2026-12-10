import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { OptimizedImage } from '../OptimizedImage';
import { radius, spacing } from '../../lib/theme';

// Optional attachment on an Iris Has Thoughts post (loungeGetThreadReplies
// v10, thread.attachment): an image shown as is, or a 3x4 book grid drawn
// here. A grid tile opens its book's details screen; pushing keeps this
// screen mounted, so Back returns to the same scroll position.

export type IrisAttachmentBook = {
  workId: string;
  title: string | null;
  author: string | null;
  coverUrl: string | null;
};

export type IrisAttachmentData =
  | { type: 'image'; imageUrl: string; imageWidth: number | null; imageHeight: number | null }
  | {
      type: 'grid';
      cells: { index: number; heading: string | null; name: string | null; book: IrisAttachmentBook | null }[];
    };

const COLORS = {
  background: '#F0EDE4',
  tile: '#F5DDE3',
  heading: '#B83255',
  text: '#1A1A2E',
  muted: '#9B6B9B',
};

const COVER_WIDTH = 50;
const COVER_HEIGHT = 75;

export default function IrisAttachment({ attachment }: { attachment: IrisAttachmentData }) {
  const router = useRouter();

  if (attachment.type === 'image') {
    const aspectRatio = attachment.imageWidth && attachment.imageHeight
      ? attachment.imageWidth / attachment.imageHeight
      : 1;
    return (
      <View style={[styles.imageFrame, { aspectRatio }]}>
        <Image source={{ uri: attachment.imageUrl }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} />
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {attachment.cells.map(({ index, heading, name, book }) => (
        <TouchableOpacity
          key={index}
          style={styles.tile}
          activeOpacity={0.75}
          disabled={!book}
          onPress={() => book && router.push(`/book?workId=${encodeURIComponent(book.workId)}` as any)}
          accessibilityRole="button"
          accessibilityLabel={[heading, name, book?.title].filter(Boolean).join(', ')}
          accessibilityState={{ disabled: !book }}
        >
          <Text style={styles.heading} numberOfLines={1} maxFontSizeMultiplier={1.2}>{heading ?? ''}</Text>
          <View style={styles.cover}>
            {book?.coverUrl ? (
              <OptimizedImage uri={book.coverUrl} style={styles.cover} contentFit="contain" />
            ) : (
              <View style={[styles.cover, styles.coverEmpty]}>
                <Text style={styles.coverEmptyText}>📖</Text>
              </View>
            )}
          </View>
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.2}>{name ?? ''}</Text>
          <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.2}>{book?.title ?? ''}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  imageFrame: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
    backgroundColor: COLORS.background,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  tile: {
    width: '32%',
    height: 172,
    backgroundColor: COLORS.tile,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 5,
    alignItems: 'center',
  },
  heading: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 11,
    letterSpacing: 1.2,
    color: COLORS.heading,
    marginBottom: 4,
  },
  cover: { width: COVER_WIDTH, height: COVER_HEIGHT, borderRadius: 3, marginBottom: 4 },
  coverEmpty: { backgroundColor: 'rgba(184,50,85,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 0 },
  coverEmptyText: { fontSize: 18 },
  name: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 11,
    lineHeight: 14,
    color: COLORS.text,
    textAlign: 'center',
  },
  title: {
    fontFamily: 'Nunito_400Regular_Italic',
    fontSize: 10,
    lineHeight: 13,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 2,
  },
});
