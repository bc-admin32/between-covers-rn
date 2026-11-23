// Cognito account linking: the pre sign-up trigger links a new federated
// identity (Apple / Google / Amazon) to the member's existing account, and the
// sign-in that triggered the link fails with
//
//   error_description=PreSignUp failed with error Already found an entry for username …
//
// on the OAuth redirect. Running the same provider sign-in again succeeds (the
// identity is linked by then), so the app retries once without telling the user.
//
// The OAuth `state` carries the sign-in method (google / apple / amazon), with
// ":retry" added on the retry, so an error redirect from the retry can be told
// apart from a second delivery of the first one (Android delivers the redirect
// both to the auth session and as a deep link).
//
// No React Native imports, so this can be tested on its own.

export type SocialProvider = 'Google' | 'LoginWithAmazon' | 'SignInWithApple';
export type SignInMethod = 'google' | 'apple' | 'amazon';

const LINK_ERROR = 'already found an entry for username';
const RETRY_SUFFIX = ':retry';

export const LINK_RETRY_FAILED_MESSAGE =
  'Hmm... looks like we hit a little snag. Please try signing in again.';

export function methodForProvider(provider: SocialProvider): SignInMethod {
  return provider === 'Google' ? 'google' : provider === 'SignInWithApple' ? 'apple' : 'amazon';
}

export function providerForMethod(method: string | null | undefined): SocialProvider | null {
  switch (method) {
    case 'google': return 'Google';
    case 'apple': return 'SignInWithApple';
    case 'amazon': return 'LoginWithAmazon';
    default: return null;
  }
}

// OAuth state for a sign-in: the method, plus ":retry" on the link retry.
export function buildAuthState(method: SignInMethod, isRetry: boolean): string {
  return isRetry ? `${method}${RETRY_SUFFIX}` : method;
}

// The OAuth state back from the redirect → the method and whether this was
// the link retry. A missing state gives method null.
export function parseAuthState(state: unknown): { method: string | null; isRetry: boolean } {
  const s = firstString(state);
  if (!s) return { method: null, isRetry: false };
  const isRetry = s.endsWith(RETRY_SUFFIX);
  const method = isRetry ? s.slice(0, -RETRY_SUFFIX.length) : s;
  return { method: method || null, isRetry };
}

// Router params can be string | string[].
function firstString(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && typeof v[0] === 'string') return v[0];
  return null;
}

// error_description may arrive raw ("+" for spaces, %-encoded) or already
// decoded; normalize either way.
function normalizeDescription(raw: string): string {
  const spaced = raw.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(spaced).toLowerCase();
  } catch {
    return spaced.toLowerCase();
  }
}

// Redirect params (router params or URLSearchParams-like) → error_description.
function descriptionFrom(input: string | Record<string, unknown> | null | undefined): string | null {
  if (input == null) return null;
  if (typeof input === 'string') {
    try {
      return new URL(input).searchParams.get('error_description');
    } catch {
      return null;
    }
  }
  return firstString(input.error_description);
}

// True when the redirect (a URL, or router params) carries the account-link
// error. Matches part of the text, ignoring case.
export function isLinkRetryError(input: string | Record<string, unknown> | null | undefined): boolean {
  const description = descriptionFrom(input);
  return !!description && normalizeDescription(description).includes(LINK_ERROR);
}

// The OAuth state on a redirect URL (null when absent or unparseable).
export function stateFromUrl(url: string): string | null {
  try {
    return new URL(url).searchParams.get('state');
  } catch {
    return null;
  }
}

// One retry per sign-in attempt, shared by every path a redirect can arrive
// on. Reset when the member taps a provider.
let retryClaimed = false;

export function resetLinkRetry(): void {
  retryClaimed = false;
}

// True for the first caller only, until the next reset.
export function claimLinkRetry(): boolean {
  if (retryClaimed) return false;
  retryClaimed = true;
  return true;
}
