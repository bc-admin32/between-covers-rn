import { View, StyleSheet } from 'react-native';
import IrisVoiceView from './IrisVoiceView';
import { useIrisVoiceLoop } from './useIrisVoiceLoop';
import type { IrisBook } from '../../lib/irisBooks';

// Voice mode for the Iris chat screen. The screen loads this file only when
// the user switches to voice, so the audio libraries (expo-audio,
// @siteed/audio-studio) are never loaded for text chat. Mounting this starts
// the mic; unmounting it stops everything.

type Props = {
  paddingBottom: number;
  sessionId: string | null;
  from: string;
  openingMessage: string;
  onSessionId: (id: string) => void;
  onTurn: (turn: { transcript: string; reply: string; books: IrisBook[] }) => void;
  // A recommended book's card was tapped (the screen leaves voice first).
  onOpenBook: (book: IrisBook) => void;
  onTermsRequired: () => void;
  onBackground: () => void;
  onVoiceLimitReached: (goodbye: string | null) => void;
};

export default function IrisVoiceSession({ paddingBottom, onOpenBook, ...loopOpts }: Props) {
  const voice = useIrisVoiceLoop({ ...loopOpts, active: true });

  return (
    <View style={[styles.body, { paddingBottom }]}>
      <IrisVoiceView
        phase={voice.phase}
        level={voice.level}
        replyText={voice.replyText}
        books={voice.replyBooks}
        onOpenBook={onOpenBook}
        error={voice.error}
        onPressCircle={voice.interrupt}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
});
