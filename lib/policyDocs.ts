// The four policy documents: where each one is loaded from, which one a link
// points to, and which ones a member has already opened on the acceptance
// screen. No React Native imports, so this can be tested on its own.

export type PolicyDoc =
  | 'terms-of-use' | 'privacy-policy' | 'community-guidelines' | 'reporting-enforcement';

const S3 = 'https://betweencovers-legal-documents.s3.us-east-1.amazonaws.com';

export const POLICY_URLS: Record<PolicyDoc, string> = {
  'terms-of-use':          `${S3}/terms-of-use.html`,
  'privacy-policy':        `${S3}/privacy-policy.html`,
  'community-guidelines':  `${S3}/community-guidelines.html`,
  'reporting-enforcement': `${S3}/reporting-enforcement.html`,
};

export const POLICY_DOCS = Object.keys(POLICY_URLS) as PolicyDoc[];

// Short and full names, as used in ?doc= and in the website's addresses.
const NAMES = new Map<string, PolicyDoc>([
  ['terms', 'terms-of-use'],
  ['terms-of-use', 'terms-of-use'],
  ['privacy', 'privacy-policy'],
  ['privacy-policy', 'privacy-policy'],
  ['community', 'community-guidelines'],
  ['community-guidelines', 'community-guidelines'],
  ['reporting', 'reporting-enforcement'],
  ['reporting-enforcement', 'reporting-enforcement'],
]);

export function policyDocFromName(name: string | undefined): PolicyDoc | null {
  return NAMES.get(name ?? '') ?? null;
}

// The policy a link points to, or null for any other link:
//   the document itself     <S3>/privacy-policy.html
//   links in older versions <S3 or website>/profile/legal/document?doc=privacy-policy
//   links in newer versions https://www.betweencovers.app/privacy
export function policyDocFromUrl(url: string): PolicyDoc | null {
  const match = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(url);
  if (!match) return null;
  const host = match[1].toLowerCase();
  const path = match[2].replace(/\/+$/, '');
  const onS3 = `https://${host}` === S3;
  const onSite = host === 'betweencovers.app' || host === 'www.betweencovers.app';
  if (!onS3 && !onSite) return null;
  if (path === '/profile/legal/document') {
    return policyDocFromName(/(?:^|&)doc=([a-z-]+)/.exec(match[3] ?? '')?.[1]);
  }
  if (onS3) return POLICY_DOCS.find((doc) => path === `/${doc}.html`) ?? null;
  return policyDocFromName(path.slice(1));
}

// ── Opened on the acceptance screen ────────────────────────────────────────

// Cleared once accepted (acceptance.tsx) and on sign-out (lib/signout.ts).
export const OPENED_POLICIES_KEY = 'bc_opened_policies';

// Each policy is kept with the version of the file that was opened, so new
// policy text has to be opened again.
export type PolicyVersions = Partial<Record<PolicyDoc, string>>;
export type OpenedPolicies = { owner: string; mode: string; docs: PolicyVersions };

// What's still valid from the saved value: same account, same kind of
// acceptance, and the file hasn't changed since. A policy whose current
// version is unknown (offline) doesn't count as opened.
export function restoreOpened(
  raw: string | null, owner: string, mode: string, current: PolicyVersions,
): PolicyVersions {
  let saved: Partial<OpenedPolicies> | null = null;
  try { saved = raw ? JSON.parse(raw) : null; } catch {}
  if (!saved || saved.owner !== owner || saved.mode !== mode) return {};
  const docs: PolicyVersions = {};
  for (const doc of POLICY_DOCS) {
    const version = saved.docs?.[doc];
    if (version && version === current[doc]) docs[doc] = version;
  }
  return docs;
}
