// Tests for lib/policyDocs.ts: which links open in the app's policy screen,
// and which opened policies survive a restart.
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
const src = readFileSync(join(here, '..', 'policyDocs.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'policy-docs-')), 'policyDocs.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const m = await import(pathToFileURL(out).href);

const S3 = 'https://betweencovers-legal-documents.s3.us-east-1.amazonaws.com';
const SITE = 'https://www.betweencovers.app';
const PATHS = {
  'terms-of-use': 'terms', 'privacy-policy': 'privacy',
  'community-guidelines': 'community-guidelines', 'reporting-enforcement': 'reporting-enforcement',
};

test('old, new and direct links all find their policy', () => {
  for (const [doc, path] of Object.entries(PATHS)) {
    for (const url of [
      `${S3}/profile/legal/document?doc=${doc}`,
      `${SITE}/profile/legal/document?doc=${doc}`,
      `${SITE}/${path}`, `${SITE}/${path}/`, `${SITE}/${path}#s4`,
      `https://betweencovers.app/${path}`,
      `${S3}/${doc}.html`, `${S3}/${doc}.html#s4`,
    ]) assert.equal(m.policyDocFromUrl(url), doc, url);
  }
});

test('other links are not policies', () => {
  for (const url of [
    'mailto:support@betweencovers.app', 'about:blank', '', SITE, `${SITE}/`, `${SITE}/pricing`,
    `${S3}/profile/legal/document?doc=other`, `${S3}/profile/legal/document`,
    'https://example.com/privacy', 'https://www.betweencovers.app.example.com/terms',
    'https://policies.google.com/privacy', `${SITE}/constructor`,
  ]) assert.equal(m.policyDocFromUrl(url), null, url);
});

const saved = JSON.stringify({
  owner: 'a', mode: 'onboarding', docs: { 'terms-of-use': '"1"', 'privacy-policy': '"2"' },
});
const now = { 'terms-of-use': '"1"', 'privacy-policy': '"2"', 'community-guidelines': '"3"' };

test('opened policies come back after a restart', () => {
  assert.deepEqual(m.restoreOpened(saved, 'a', 'onboarding', now),
    { 'terms-of-use': '"1"', 'privacy-policy': '"2"' });
});

test('a policy with new text has to be opened again', () => {
  assert.deepEqual(m.restoreOpened(saved, 'a', 'onboarding', { ...now, 'terms-of-use': '"9"' }),
    { 'privacy-policy': '"2"' });
});

test('nothing carries over to another account, a re-acceptance, or offline', () => {
  assert.deepEqual(m.restoreOpened(saved, 'b', 'onboarding', now), {});
  assert.deepEqual(m.restoreOpened(saved, 'a', 'reaccept', now), {});
  assert.deepEqual(m.restoreOpened(saved, 'a', 'onboarding', {}), {});
});

test('missing or damaged saved values are ignored', () => {
  for (const raw of [null, '', 'nope', 'null', '5', '{}', '{"owner":"a","mode":"onboarding"}']) {
    assert.deepEqual(m.restoreOpened(raw, 'a', 'onboarding', now), {});
  }
});
