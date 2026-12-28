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
  // Every book Iris recommended this voice session, newest first. Held by the
  // chat screen (fed from onTurn) so it outlasts this component.
  books: IrisBook[];
  // A book in the tray was tapped (the screen leaves voice first, then comes
  // back to it after the book page).
  onOpenBook: (book: IrisBook) => void;
  onTermsRequired: () => void;
  onBackground: () => void;
  onVoiceLimitReached: (goodbye: string | null) => void;
  // Paused (the app went to the background): the mic and Iris are off, the
  // screen stays. Tapping Iris calls onResume, which turns voice back on.
  paused: boolean;
  onResume: () => void;
  // A subtle line under Iris (the paused-voice notice).
  notice: string | null;
  // How many times the "Iris is AI" reminder came due in this voice session.
  aiReminder: number;
};

export default function IrisVoiceSession({ paddingBottom, books, onOpenBook, paused, onResume, notice, aiReminder, ...loopOpts }: Props) {
  // active off stops the mic and playback; on again starts the mic the same
  // way as entering voice mode.
  const voice = useIrisVoiceLoop({ ...loopOpts, active: !paused });

  return (
    <View style={[styles.body, { paddingBottom }]}>
      <IrisVoiceView
        phase={voice.phase}
        level={voice.level}
        micLevel={voice.micLevel}
        replyText={voice.replyText}
        books={books}
        onOpenBook={onOpenBook}
        error={voice.error}
        onPressCircle={paused ? onResume : voice.interrupt}
        notice={notice}
        aiReminder={aiReminder}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
});
