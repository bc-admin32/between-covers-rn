// Rules for The Confessional. Pure, so they can be tested. The server decides
// who may post and when; anything missing or odd here falls back to how the
// app worked before these fields existed.

export type SupportLink = { label: string; url: string };
// Sent with a refused confession that sounds like its writer may be at risk.
export type ConfessionSupport = {
  countryName: string | null;
  actions: SupportLink[];
  emergency: SupportLink | null;
  moreHelp: SupportLink | null;
  // The message in parts, shown around the buttons. Without `before`, the
  // whole message goes above them instead.
  before: string[];
  note: string | null;
  after: string[];
};

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const paragraphs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

function link(v: unknown): SupportLink | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const label = str(o.label);
  const url = str(o.url);
  return label && /^(tel|sms|https):/i.test(url) ? { label, url } : null;
}

// Null when there is nothing to offer: the message then shows on its own.
export function parseSupport(v: unknown): ConfessionSupport | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const actions = (Array.isArray(o.actions) ? o.actions : []).map(link).filter((l): l is SupportLink => !!l);
  const emergency = link(o.emergency);
  const moreHelp = link(o.moreHelp);
  if (!actions.length && !emergency && !moreHelp) return null;
  return {
    countryName: str(o.countryName) || null, actions, emergency, moreHelp,
    before: paragraphs(o.before), note: str(o.note) || null, after: paragraphs(o.after),
  };
}

// The number (or web address) behind a button, when its label doesn't already
// say it: some tablets can't call, so it must always be there to read.
export function linkDetail({ label, url }: SupportLink): string | null {
  const web = /^https:\/\/(?:www\.)?([^/?#]+)/i.exec(url);
  if (web) return label.toLowerCase().includes(web[1].toLowerCase()) ? null : web[1];
  let number = url.replace(/^(tel|sms):(\/\/)?/i, '').split(/[?&;]/)[0];
  try { number = decodeURIComponent(number); } catch { /* shown as sent */ }
  const digits = number.replace(/\D/g, '');
  if (!digits) return null;
  // Whole numbers in the label, compared by their last 7 digits so "0917…"
  // matches "+63917…".
  const shown = (label.match(/\d(?:[\s().-]*\d)*/g) ?? []).map((n) => n.replace(/\D/g, ''));
  const same = shown.some((n) => n === digits || (n.length >= 7 && digits.length >= 7 && n.slice(-7) === digits.slice(-7)));
  return same ? null : number;
}

// "You can share again at midnight." (or "after 2:00 PM", "after 1:00 AM
// tomorrow") in the member's own time, or null (no time sent, or it has
// passed) to keep the older wording.
export function shareAgainText(nextPostAt: unknown, now: Date = new Date()): string | null {
  if (typeof nextPostAt !== 'string') return null;
  const at = new Date(nextPostAt);
  if (Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) return null;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTomorrow = at.toDateString() === tomorrow.toDateString();
  if (isTomorrow && at.getHours() === 0 && at.getMinutes() === 0) return 'You can share again at midnight.';
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `You can share again after ${time}${isTomorrow ? ' tomorrow' : ''}.`;
}

// What the server said when it refused a post, or null for anything that isn't
// its answer to the member (server trouble, a lapsed session, a bare code).
// Already shared today: the same "share again" line as everywhere else, in
// their own time.
export function refusalMessage(status: number | null, body: unknown, now: Date = new Date()): string | null {
  if (status === null || status < 400 || status >= 500 || status === 401) return null;
  const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const again = o.code === 'ALREADY_POSTED_TODAY' ? shareAgainText(o.nextPostAt, now) : null;
  if (again) return again;
  const text = str(o.message) || str(o.error);
  return /\s/.test(text) ? text : null;
}
