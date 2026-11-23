// Tests for lib/authLinkRetry.ts: spotting Cognito's account-link error on the
// OAuth redirect, the OAuth state that marks the retry, and the retry-once latch.
//
// Run: npm run test:voice
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'authLinkRetry.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'auth-link-')), 'authLinkRetry.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const m = await import(pathToFileURL(out).href);

const REDIRECT = 'com.betweencovers.app://redirect';

test('the link error is spotted in a redirect URL, however it is encoded', () => {
  const urls = [
    `${REDIRECT}?error_description=PreSignUp+failed+with+error+Already+found+an+entry+for+username+Google_123.+&state=google&error=invalid_request`,
    `${REDIRECT}?error_description=PreSignUp%20failed%20with%20error%20Already%20found%20an%20entry%20for%20username%20SignInWithApple_abc&state=apple&error=invalid_request`,
    `${REDIRECT}?error_description=Already+found+an+entry+for+username+LoginWithAmazon_x&error=invalid_request`,
    `${REDIRECT}?error=invalid_request&error_description=ALREADY+FOUND+AN+ENTRY+FOR+USERNAME+google_1`,
  ];
  for (const url of urls) assert.equal(m.isLinkRetryError(url), true, url);
});

test('the link error is spotted in router params (decoded or raw)', () => {
  assert.equal(m.isLinkRetryError({
    error: 'invalid_request',
    error_description: 'PreSignUp failed with error Already found an entry for username Google_123. ',
    state: 'google',
  }), true);
  assert.equal(m.isLinkRetryError({ error_description: 'Already+found+an+entry+for+username+Google_1' }), true);
  assert.equal(m.isLinkRetryError({ error_description: ['Already found an entry for username x'] }), true);
  // A stray "%" in an already-decoded description doesn't break the check.
  assert.equal(m.isLinkRetryError({ error_description: '100% Already found an entry for username x' }), true);
});

test('other redirects are not the link error', () => {
  const notLink = [
    `${REDIRECT}?code=abc123&state=google`,
    `${REDIRECT}?error=access_denied&error_description=User+cancelled+the+login&state=apple`,
    `${REDIRECT}?error_description=PreSignUp+failed+with+error+Something+else.&state=google`,
    `${REDIRECT}`,
    'not a url',
    '',
  ];
  for (const url of notLink) assert.equal(m.isLinkRetryError(url), false, url);
  for (const params of [null, undefined, {}, { code: 'abc' }, { error_description: 42 }]) {
    assert.equal(m.isLinkRetryError(params), false);
  }
});

test('providers and methods map both ways', () => {
  for (const [provider, method] of [['Google', 'google'], ['SignInWithApple', 'apple'], ['LoginWithAmazon', 'amazon']]) {
    assert.equal(m.methodForProvider(provider), method);
    assert.equal(m.providerForMethod(method), provider);
  }
  for (const v of [undefined, null, '', 'facebook', 'google:retry']) assert.equal(m.providerForMethod(v), null);
});

test('the OAuth state marks the retry and round-trips', () => {
  assert.equal(m.buildAuthState('google', false), 'google');
  assert.equal(m.buildAuthState('apple', true), 'apple:retry');
  assert.deepEqual(m.parseAuthState('google'), { method: 'google', isRetry: false });
  assert.deepEqual(m.parseAuthState('apple:retry'), { method: 'apple', isRetry: true });
  assert.deepEqual(m.parseAuthState(['amazon:retry']), { method: 'amazon', isRetry: true });
  for (const v of [undefined, null, '', 3]) assert.deepEqual(m.parseAuthState(v), { method: null, isRetry: false });
  assert.equal(m.stateFromUrl(`${REDIRECT}?error=x&state=google%3Aretry`), 'google:retry');
  assert.equal(m.stateFromUrl(`${REDIRECT}?error=x&state=google:retry`), 'google:retry');
  assert.equal(m.stateFromUrl(`${REDIRECT}?error=x`), null);
  assert.equal(m.stateFromUrl('not a url'), null);
});

test('one retry per sign-in attempt; a new tap allows one more', () => {
  m.resetLinkRetry();
  assert.equal(m.claimLinkRetry(), true);
  // The same error delivered again (auth session and deep link) can't retry twice.
  assert.equal(m.claimLinkRetry(), false);
  assert.equal(m.claimLinkRetry(), false);
  m.resetLinkRetry();
  assert.equal(m.claimLinkRetry(), true);
});

test('the failed-retry message is the agreed wording', () => {
  assert.equal(m.LINK_RETRY_FAILED_MESSAGE, 'Hmm... looks like we hit a little snag. Please try signing in again.');
});
