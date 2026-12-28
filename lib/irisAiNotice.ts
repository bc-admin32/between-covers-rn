// The "Iris is AI" notices, and when the reminder is due (New York General
// Business Law 1702: at the start of a chat, at least once a day, and every
// three hours of a continuing one). Shown on screen only: never sent to the
// server or saved in the conversation.
// No React Native imports, so this can be tested on its own.

// Chat header, typed and voice.
export const IRIS_HEADER_LINE = 'Your AI Reading Companion';
// Under her picture on the voice screen.
export const IRIS_AI_LINE = 'Iris is AI, not a person';
export const IRIS_AI_REMINDER = 'Reminder: Iris is AI, not a person.';
// Policy acceptance screen, next to (not part of) the age statement.
export const AI_COMPANION_NOTE =
  'Between Covers includes Iris, an AI companion. AI companions may not be suitable for some minors.';

// When the reminder was last shown on this device (ms). Cleared on sign-out.
export const IRIS_AI_REMINDER_KEY = 'bc_iris_ai_reminder_at';

export const REMINDER_INTERVAL_MS = 3 * 60 * 60 * 1000;

export function parseShownAt(raw: string | null): number | null {
  const at = raw === null ? NaN : Number(raw);
  return Number.isFinite(at) && at > 0 ? at : null;
}

// While a chat stays open: three hours since the last reminder. A time in the
// future means the clock was changed: show it.
export function reminderDueInChat(shownAt: number | null, now: number): boolean {
  return shownAt === null || shownAt > now || now - shownAt >= REMINDER_INTERVAL_MS;
}

// Opening the chat or coming back to it: also due on a new day (the phone's).
export function reminderDueOnOpen(shownAt: number | null, now: number): boolean {
  if (shownAt === null || reminderDueInChat(shownAt, now)) return true;
  return new Date(shownAt).toDateString() !== new Date(now).toDateString();
}
