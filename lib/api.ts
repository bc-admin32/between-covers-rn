import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import { ensureFresh, refreshSession, clearRefreshToken } from './auth';
import { getGuestPreferencesHeader } from './guestPreferences';
import { getGuestId } from './guestId';

type ExpoFetchResponse = Awaited<ReturnType<typeof expoFetch>>;

export const API_BASE = 'https://api.betweencovers.app';

// Valid JWT characters: base64url (A-Z a-z 0-9 - _ =) plus two dots.
const JWT_RE = /^[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+$/;

async function getToken(): Promise<string | null> {
  const raw = await SecureStore.getItemAsync('bc_id_token');
  if (!raw) return null;

  // Trim any stray whitespace/newlines that SecureStore may have preserved —
  // even a single trailing \n makes AWS reject the Authorization header.
  const token = raw.trim();

  // A valid JWT is exactly three base64url segments separated by dots.
  // Discard and clear anything that doesn't match so we never forward a
  // malformed Authorization header to the API.
  if (!JWT_RE.test(token)) {
    await SecureStore.deleteItemAsync('bc_id_token').catch(() => {});
    return null;
  }

  return token;
}

// True when a well-formed id token is stored. Guest mode == !hasSession().
export async function hasSession(): Promise<boolean> {
  return (await getToken()) !== null;
}

// ── Guest mode ──────────────────────────────────────────────────────────
// With no token, these GETs are served by the public /guest mirror (same
// query params, same response shape plus isGuest: true, per-user fields
// defaulted).
const GUEST_REWRITE_EXACT = new Set([
  '/home/resolve',
  '/cozy/home',
  '/library/discover',
  '/live',
  '/lounge/resolve',
  '/lounge/thread/replies',
  '/lounge/archive',
  '/lounge/monthly/prompt',
  '/lounge/monthly/submissions',
  '/lounge/confession/list',
  '/lines',
  '/catalog/filter',
]);
// Guest POSTs served by the /guest mirror (same body).
const GUEST_REWRITE_POST = new Set([
  '/cozy/iris/daily/viewed',
]);
// Guest calls that carry the device guest ID (X-BC-Guest-Id header), so the
// backend can remember per-guest state: the monthly greeting video.
const GUEST_ID_ROUTES = new Set([
  'GET /home/resolve',
  'POST /cozy/iris/daily/viewed',
]);
const GUEST_REWRITE_PATTERNS = [
  /^\/cozy\/media\/[^/]+$/,
  /^\/cozy\/spotlight\/[^/]+$/,
  /^\/library\/(?!snapshot$|discover$)[^/]+$/,
];
// Routes that are already public — called as-is without a token.
const GUEST_OPEN = new Set([
  'GET /cozy/new-releases',
  'GET /cozy/off-shelf',
  'GET /live/active',
  'GET /taxonomy',
  'GET /legal',
  'POST /events/batch',
]);
const GUEST_PREFERENCE_PATHS = new Set([
  '/catalog/filter',
  '/cozy/home',
  '/library/discover',
  '/cozy/new-releases',
  '/cozy/off-shelf',
]);

function splitPath(path: string): [string, string] {
  const q = path.indexOf('?');
  return q >= 0 ? [path.slice(0, q), path.slice(q)] : [path, ''];
}

// Returns the path to call without a token, or null if the route needs an
// account. Guests must never reach an authenticated route — screens gate the
// UI (lib/useGuest), and this is the backstop so a missed gate fails locally
// instead of firing a 401.
function guestPath(method: string, path: string): string | null {
  const [pathname, query] = splitPath(path);
  if (method === 'GET') {
    if (GUEST_REWRITE_EXACT.has(pathname) || GUEST_REWRITE_PATTERNS.some((re) => re.test(pathname))) {
      return `/guest${pathname}${query}`;
    }
  }
  if (method === 'POST' && GUEST_REWRITE_POST.has(pathname)) return `/guest${pathname}${query}`;
  if (GUEST_OPEN.has(`${method} ${pathname}`)) return path;
  return null;
}

// Thrown for any non-2xx response. Callers that need to branch on the
// status or response body (e.g. live-event restriction screens that read
// body.reason on a 403) should catch ApiError and inspect those fields
// rather than parsing the message string.
export class ApiError extends Error {
  status: number;
  body: any;
  constructor(status: number, body: any, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// After a 401 on an authenticated call: the token to retry with, or null to
// give up. If another call already refreshed (stored token differs from the
// one we sent), reuse that; otherwise refresh once. A rejected refresh token
// is dropped (no retry storm) but the user is NOT signed out mid-screen — the
// original 401 surfaces, and the next launch routes the dead session to guest.
async function tokenForRetry(sent: string): Promise<string | null> {
  const current = await getToken();
  if (current && current !== sent) return current;
  const result = await refreshSession();
  if (result === 'refreshed') return getToken();
  if (result === 'rejected') await clearRefreshToken();
  return null;
}

// asGuest: send without a token even when signed in (guest-path rules apply).
async function apiFetch<T>(path: string, options: RequestInit = {}, asGuest = false): Promise<T> {
  let token = asGuest ? null : await getToken();
  // Proactive: refresh before sending if the id token is about to expire.
  if (token) token = await ensureFresh(token);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> ?? {}),
  };
  let url = path;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    const method = (options.method ?? 'GET').toUpperCase();
    const rewritten = guestPath(method, path);
    if (!rewritten) {
      if (__DEV__) console.warn(`[api] guest blocked: ${method} ${path}`);
      throw new ApiError(401, { guestBlocked: true }, `Guest blocked: ${method} ${path}`);
    }
    url = rewritten;
    const [pathname] = splitPath(path);
    if (method === 'GET' && GUEST_PREFERENCE_PATHS.has(pathname)) {
      const preferences = await getGuestPreferencesHeader();
      if (preferences) headers['X-BC-Guest-Prefs'] = preferences;
    }
    if (GUEST_ID_ROUTES.has(`${method} ${pathname}`)) {
      headers['X-BC-Guest-Id'] = await getGuestId();
    }
  }

  let res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });

  // Reactive: refresh once and retry once. Guest calls send no token and
  // never get here.
  if (res.status === 401 && token) {
    const retryToken = await tokenForRetry(token);
    if (retryToken) {
      headers['Authorization'] = `Bearer ${retryToken}`;
      res = await fetch(`${API_BASE}${url}`, {
        ...options,
        headers,
      });
    }
  }

  if (res.status === 204) return undefined as T;

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body?.message ?? body?.error ?? (body ? JSON.stringify(body) : null);
    throw new ApiError(res.status, body, `HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export function apiGet<T = any>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'GET' });
}

export function apiPost<T = any>(
  path: string,
  body?: unknown,
  opts: { headers?: Record<string, string>; asGuest?: boolean } = {}
): Promise<T> {
  return apiFetch<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    body: body ? JSON.stringify(body) : undefined,
  }, opts.asGuest);
}

export function apiPatch<T = any>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete<T = any>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'DELETE' });
}

// POST to an absolute URL (e.g. a Lambda Function URL) and return the
// response unread, so the caller can stream the body. Uses expo/fetch, whose
// response.body delivers data as it arrives (the global fetch buffers it).
// Same auth as apiFetch: refresh before sending, and once more after a 401.
// Signed-in only. Throws ApiError for a non-2xx response.
export async function apiPostStream(url: string, body: unknown): Promise<ExpoFetchResponse> {
  let token = await getToken();
  if (!token) throw new ApiError(401, { guestBlocked: true }, `Guest blocked: POST ${url}`);
  token = await ensureFresh(token);

  const send = (t: string) => expoFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify(body),
  });

  let res = await send(token);
  if (res.status === 401) {
    const retryToken = await tokenForRetry(token);
    if (retryToken) res = await send(retryToken);
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const detail = errBody?.message ?? errBody?.error ?? (errBody ? JSON.stringify(errBody) : null);
    throw new ApiError(res.status, errBody, `HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res;
}