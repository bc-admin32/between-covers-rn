// "Update available" rules (components/UpdatePrompt.tsx). Pure, so they can be
// tested. Anything missing or odd means no message: it must never keep someone
// out by mistake.

export type UpdatePromptInfo = {
  version: string;
  // Below the emergency minimum: no "Not now".
  required: boolean;
  // Replaces the default text.
  message: string | null;
};
export type UpdateSnooze = { version: string; at: number };

const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

function parseVersion(v: unknown): number[] | null {
  if (typeof v !== 'string' || !/^\d+(\.\d+){1,3}$/.test(v.trim())) return null;
  return v.trim().split('.').map(Number);
}

// By number, not by letter: 1.10.0 is newer than 1.9.0, and 1.9 equals 1.9.0.
function isOlder(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff < 0;
  }
  return false;
}

// `answer`: GET /guest/app-version. `snooze`: the last "Not now".
export function updateToShow(
  installed: unknown, answer: unknown, snooze: UpdateSnooze | null, now: number,
): UpdatePromptInfo | null {
  const a = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
  const mine = parseVersion(installed);
  const latest = parseVersion(a.latest);
  if (!mine || !latest || !isOlder(mine, latest)) return null;

  const version = (a.latest as string).trim();
  const minimum = parseVersion(a.minimum);
  // A minimum above the newest version can't be met by updating, so it's ignored.
  const required = !!minimum && isOlder(mine, minimum) && !isOlder(latest, minimum);

  // A time in the future means the phone's clock was changed: ask again.
  const snoozed = !!snooze && snooze.version === version && now >= snooze.at && now - snooze.at < SNOOZE_MS;
  if (snoozed && !required) return null;

  const message = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : null;
  return { version, required, message };
}
