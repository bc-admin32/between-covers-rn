// When Iris voice ends because of the weekly voice cap, the chat shows her
// goodbye as her last message, with a small muted line under it. No alert.
// No React Native imports, so this can be tested on its own.

export const VOICE_CAP_NOTICE = 'Voice conversations return next week.';

// Shown under Iris on the paused voice screen when voice stopped because the
// app went to the background. Tapping her resumes.
export const VOICE_INTERRUPTED_NOTICE =
  'Your chat with Iris was interrupted when you left the app. Tap her to keep talking';

export type CapChatMessage = {
  id: string;
  role: 'iris' | 'user' | 'notice';
  text: string;
  voiceCapNotice?: boolean;
};

// The chat after the voice cap ended voice mode.
//   goodbye: Iris's goodbye text when it isn't in the chat yet (the reply had
//            no transcript, so it never became a turn); null when it already
//            is (it arrived as a normal turn, whether or not the audio played)
//            or there is none.
// The goodbye (if given) is added as Iris's last message, and her last
// message is marked to show VOICE_CAP_NOTICE under it. Marked once: a chat
// that already shows the notice is returned unchanged.
export function withVoiceCapNotice<M extends CapChatMessage>(
  messages: M[],
  goodbye: string | null,
  newIrisMessage: (text: string) => M,
): M[] {
  if (messages.some((m) => m.voiceCapNotice)) return messages;
  const text = goodbye?.trim();
  const next = text ? [...messages, newIrisMessage(text)] : [...messages];
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].role === 'iris') {
      next[i] = { ...next[i], voiceCapNotice: true };
      return next;
    }
  }
  return messages;
}
