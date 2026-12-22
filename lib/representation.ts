// Representation filter: who the leads are, plus authors confirmed in the
// admin Authors page. One chip covers both: "Black" = a Black lead OR a
// confirmed Black author. Keys are BookCatalog.representation values; the
// server (catalogFilter, newReleasesGet) sends each book's combined groups as
// `repGroups`.

// Shown first, in this order, when they have books. Everything else follows
// by book count, behind "Show more".
export const REP_FEATURED = [
  'BLACK_AFRICAN_AMERICAN',
  'ASIAN',
  'SOUTH_ASIAN',
  'HISPANIC_LATINO',
  'LGBTQ',
  'SAPPHIC',
] as const;

// Chips shown before "Show more".
export const REP_TOP = 6;

const REP_LABELS: Record<string, string> = {
  BLACK_AFRICAN_AMERICAN: 'Black',
  ASIAN: 'Asian',
  SOUTH_ASIAN: 'South Asian',
  HISPANIC_LATINO: 'Latina/o',
  LGBTQ: 'LGBTQ+',
  SAPPHIC: 'Sapphic',
  ACHILLEAN: 'MM',
  INDIGENOUS: 'Indigenous',
  MIDDLE_EASTERN: 'Middle Eastern',
  MIXED_RACE_LEAD: 'Mixed race',
  INTERRACIAL: 'Interracial',
  PLUS_SIZE: 'Plus-size',
  DISABILITY: 'Disability',
  NEURODIVERGENT: 'Neurodivergent',
  MENTAL_HEALTH_REP: 'Mental health',
  CHRONIC_ILLNESS_REP: 'Chronic illness',
  SINGLE_PARENT_LEAD: 'Single parent',
  LATER_IN_LIFE: 'Later in life',
  MILITARY_VETERAN: 'Veteran',
  IMMIGRANT_STORY: 'Immigrant story',
  WORKING_CLASS: 'Working class',
  JEWISH_LEAD: 'Jewish',
  POLYAMOROUS_LEAD: 'Polyamorous',
  FOSTER_CARE: 'Foster care',
  ADOPTED_LEAD: 'Adopted',
};

export function repLabel(key: string): string {
  if (REP_LABELS[key]) return REP_LABELS[key];
  if (typeof key !== 'string') return '';
  return key
    .replace(/_(LEAD|REP)$/, '')
    .toLowerCase()
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

// Counts per group across a list of books (for screens that filter on the
// phone, like Newbies).
export function countRepGroups(books: { repGroups?: string[] }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of books) for (const g of b.repGroups ?? []) counts[g] = (counts[g] ?? 0) + 1;
  return counts;
}

// Chip order: featured groups that have books, then the rest by count. A
// selected group always stays, even if its count drops to 0.
export function orderRepChips(counts: Record<string, number>, selected: string[]): string[] {
  const has = (k: string) => (counts[k] ?? 0) > 0 || selected.includes(k);
  const featured = REP_FEATURED.filter(has) as string[];
  const rest = Object.keys(counts)
    .filter((k) => !featured.includes(k) && has(k))
    .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0) || repLabel(a).localeCompare(repLabel(b)));
  const extraSelected = selected.filter((k) => !featured.includes(k) && !rest.includes(k));
  return [...featured, ...rest, ...extraSelected];
}

// Every group the app knows, for showing the chips before any results are in
// (Discover doesn't load books until a filter is picked). Featured first.
export function repDefaultCounts(): Record<string, number> {
  const keys = [...REP_FEATURED, ...Object.keys(REP_LABELS).filter((k) => !(REP_FEATURED as readonly string[]).includes(k))];
  // Descending fake counts keep this order in orderRepChips.
  return Object.fromEntries(keys.map((k, i) => [k, keys.length - i]));
}

export function bookMatchesRep(book: { repGroups?: string[] }, selected: string[]): boolean {
  return !selected.length || (book.repGroups ?? []).some((g) => selected.includes(g));
}
