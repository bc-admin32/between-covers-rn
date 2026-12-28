// The "Iris is AI" notices, and when the reminder is due (New York General
// Business Law 1702). The chat header says it at all times, typed and voice;
// the reminder comes every three hours of a continuing chat. Shown on screen
// only: never sent to the server or saved in the conversation.
// No React Native imports, so this can be tested on its own.

// Chat header: a label (shown in capitals), her name, then this line, always
// visible.
export const IRIS_HEADER_LABEL = 'Your Reading Companion';
export const IRIS_HEADER_AI_LINE = 'AI, not a person';
// What screen readers say for the whole header.
export const IRIS_HEADER_A11Y = 'Iris. AI, not a person.';
export const IRIS_AI_REMINDER = 'Reminder: Iris is AI, not a person.';
// Policy acceptance screen, next to (not part of) the age statement.
export const AI_COMPANION_NOTE =
  'Between Covers includes Iris, an AI companion. AI companions may not be suitable for some minors.';

export const REMINDER_INTERVAL_MS = 3 * 60 * 60 * 1000;

// Three hours since the chat was opened or the last reminder (since). A time
// in the future means the clock was changed: show it.
export function reminderDue(since: number, now: number): boolean {
  return since > now || now - since >= REMINDER_INTERVAL_MS;
}
