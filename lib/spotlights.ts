// Author / Narrator Spotlight data from /cozy/home (`sections.authorSpotlight`)
// and the Indie & Newbie Authors (`sections.indieSpotlights`, 0–2 items).
// Cached responses from before indieSpotlights existed leave it out: that
// reads as an empty list.

export type FeaturedBook = { workId: string; title: string; author: string; coverUrl: string };

export type SpotlightPromo = {
  code?: string; label?: string; discount?: string; startDate?: string; endDate?: string;
};

export type AuthorSpotlight = {
  id: string;
  monthLabel: string;
  name: string;
  role: 'author' | 'narrator';
  headshotUrl: string;
  // The wide (4:3) crop for the app's photo; null for photos saved before it
  // existed (then headshotUrl shows, lined up toward the top).
  headshotWideUrl?: string | null;
  quoteShort: string;
  quoteFull: string;
  quoteSource: string | null;
  bioShort: string | null;
  bio: string;
  sitWithMe: string | null;
  // "A Little Something About {name}" (250 max).
  funFact?: string | null;
  instagramUrl: string | null;
  tiktokUrl: string | null;
  threadsUrl?: string | null;
  websiteUrl: string | null;
  promo: SpotlightPromo | null;
  featuredBooks: FeaturedBook[];
};

export type IndieLabel = 'indie' | 'newbie';

export type IndieSpotlight = AuthorSpotlight & {
  labels?: IndieLabel[];
  readersLove?: string | null;
  perfectIfYouLike?: string | null;
  qa?: { q: string; a: string }[];
  // Their own books, not in our catalog (up to 3).
  ownBooks?: OwnBook[] | null;
};

export type OwnBook = {
  title: string;
  coverUrl: string;
  link?: string | null;
  releaseDate?: string | null; // YYYY-MM-DD, or YYYY-MM for month and year only
  comingSoon?: boolean;
  blurb?: string | null; // short description (400 max)
};

export type SpotlightSections = {
  authorSpotlight?: AuthorSpotlight | null;
  indieSpotlights?: IndieSpotlight[] | null;
};

// Up to two indie authors; anything missing or malformed is an empty list.
export function indieSpotlightsOf(sections: SpotlightSections | null | undefined): IndieSpotlight[] {
  const raw = sections?.indieSpotlights;
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is IndieSpotlight => !!s && typeof s.id === 'string').slice(0, 2);
}

// The line under an indie spotlight's name; null with no known label. The
// website words it the same (between-covers-app: app/spotlight/_lib labelText).
export function indieLabelText(labels: unknown): string | null {
  const set = new Set(Array.isArray(labels) ? labels : []);
  if (set.has('indie') && set.has('newbie')) return 'Indie & Debut Author';
  if (set.has('indie')) return 'Indie Author';
  if (set.has('newbie')) return 'Debut Author';
  return null;
}

// The spotlight with this id, from the main feature or the indie list.
export function findSpotlight(
  sections: SpotlightSections | null | undefined,
  id: string,
): { spotlight: AuthorSpotlight | IndieSpotlight; indie: boolean } | null {
  const main = sections?.authorSpotlight;
  if (main && main.id === id) return { spotlight: main, indie: false };
  const indie = indieSpotlightsOf(sections).find((s) => s.id === id);
  return indie ? { spotlight: indie, indie: true } : null;
}

// A non-blank string (quoteShort / quoteFull may be "").
export function hasText(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

// Spotlights with a public web page: the main one (mind-week-…) and
// Spotlights-table ids, which start with the year (2027-…).
export function isShareableSpotlightId(id: unknown): id is string {
  return typeof id === 'string' && /^(mind-|\d{4}-)/.test(id);
}

export function spotlightShareUrl(id: string): string {
  return `https://www.betweencovers.app/spotlight/${encodeURIComponent(id)}`;
}

// Where the featured quote is from, as the web page shows it (webSiteOf there):
// a web address becomes its site name, other text stays as it is; null = none.
export function quoteSourceText(raw: unknown): string | null {
  if (!hasText(raw)) return null;
  const t = raw.trim();
  if (!/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t)) return t;
  return t.replace(/^https?:\/\//i, '').replace(/[:/?#].*$/, '').toLowerCase().replace(/^www\./, '');
}

// Their own books: missing is []; at most 3; each needs a title and an https cover.
export function ownBooksOf(raw: unknown): OwnBook[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b): b is OwnBook => !!b && hasText(b.title) && isHttpsUrl(b.coverUrl))
    .slice(0, 3);
}

function isHttpsUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  try { return new URL(v.trim()).protocol === 'https:'; } catch { return false; }
}

// A link the app may open: http(s) only.
export function safeWebLink(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch { return null; }
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// The release line on one of their own books, by the reader's local calendar
// day (the same rule as the website):
//   "YYYY-MM-DD" → "Coming April 14, 2027", until that day.
//   "YYYY-MM"    → "Coming April 2027", until that month ends.
//   no date      → "Coming Soon" when Coming Soon is checked.
export function ownBookReleaseLine(book: OwnBook, now: Date = new Date()): string | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(book.releaseDate ?? '');
  const soon = book.comingSoon === true ? 'Coming Soon' : null;
  if (!m) return soon;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  if (mo < 0 || mo > 11) return soon;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (m[3]) {
    const d = Number(m[3]);
    const release = new Date(y, mo, d);
    if (release.getMonth() !== mo || release.getDate() !== d) return soon;
    return release > today ? `Coming ${MONTHS[mo]} ${d}, ${y}` : null;
  }
  // Month only: shown through the last day of that month.
  return today < new Date(y, mo + 1, 1) ? `Coming ${MONTHS[mo]} ${y}` : null;
}
