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
  quoteShort: string;
  quoteFull: string;
  quoteSource: string | null;
  bioShort: string | null;
  bio: string;
  sitWithMe: string | null;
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

// "Indie", "Newbie Author", in that order; unknown values are ignored.
export function indieLabelTexts(labels: unknown): string[] {
  const set = new Set(Array.isArray(labels) ? labels : []);
  const out: string[] = [];
  if (set.has('indie')) out.push('Indie');
  if (set.has('newbie')) out.push('Newbie Author');
  return out;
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
