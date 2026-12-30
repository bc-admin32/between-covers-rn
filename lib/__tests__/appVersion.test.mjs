// Tests for lib/appVersion.ts: when the "Update available" message shows.
//
// Run: node --test lib/__tests__/appVersion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'appVersion.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'app-version-')), 'appVersion.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { updateToShow } = await import(pathToFileURL(out).href);

const NOW = Date.UTC(2026, 11, 29);
const HOUR = 60 * 60 * 1000;
const show = (installed, answer, snooze = null) => updateToShow(installed, answer, snooze, NOW);

test('an older build is offered the newest version', () => {
  assert.deepEqual(show('1.9.0', { latest: '1.10.0', minimum: null, message: null }),
    { version: '1.10.0', required: false, message: null });
});

test('versions compare by number', () => {
  assert.ok(show('1.9.0', { latest: '1.10.0' }));
  assert.ok(show('1.9.9', { latest: '2.0' }));
  assert.equal(show('1.10.0', { latest: '1.9.0' }), null);
  assert.equal(show('1.10', { latest: '1.10.0' }), null);
});

test('the newest version or a newer one sees nothing', () => {
  assert.equal(show('1.10.0', { latest: '1.10.0', minimum: '1.10.0' }), null);
  assert.equal(show('1.11.0', { latest: '1.10.0', minimum: '1.10.0' }), null);
});

test('anything missing or odd shows nothing', () => {
  for (const answer of [null, undefined, 'x', [], {}, { latest: null, minimum: '9.0.0' }, { latest: '' },
    { latest: 'soon' }, { latest: '1.x' }, { latest: 2 }, { latest: 'v1.10.0' }, { message: 'Hi' }]) {
    assert.equal(show('1.9.0', answer), null, JSON.stringify(answer));
  }
  for (const installed of [null, undefined, '', 'unknown', 19]) {
    assert.equal(show(installed, { latest: '1.10.0', minimum: '1.10.0' }), null, String(installed));
  }
});

test('only a build below the minimum is required to update', () => {
  assert.equal(show('1.8.0', { latest: '1.10.0', minimum: '1.9.0' }).required, true);
  assert.equal(show('1.9.0', { latest: '1.10.0', minimum: '1.9.0' }).required, false);
});

test('a minimum that is odd or above the newest version never locks anyone out', () => {
  assert.equal(show('1.9.0', { latest: '1.10.0', minimum: '1.11.0' }).required, false);
  assert.equal(show('1.9.0', { latest: '1.10.0', minimum: 'all' }).required, false);
  assert.equal(show('1.10.0', { latest: '1.10.0', minimum: '1.11.0' }), null);
});

test('"Not now" lasts 3 days, for that version only', () => {
  const answer = { latest: '1.10.0' };
  assert.equal(show('1.9.0', answer, { version: '1.10.0', at: NOW - 71 * HOUR }), null);
  assert.ok(show('1.9.0', answer, { version: '1.10.0', at: NOW - 72 * HOUR }));
  assert.ok(show('1.9.0', { latest: '1.11.0' }, { version: '1.10.0', at: NOW - HOUR }));
  assert.ok(show('1.9.0', answer, { version: '1.10.0', at: NOW + HOUR }));
  assert.ok(show('1.9.0', answer, {}));
});

test('"Not now" does not put off a required update', () => {
  assert.equal(show('1.8.0', { latest: '1.10.0', minimum: '1.9.0' }, { version: '1.10.0', at: NOW - HOUR }).required, true);
});

test('a message replaces the default text, unless it is blank', () => {
  assert.equal(show('1.9.0', { latest: '1.10.0', message: ' New look! ' }).message, 'New look!');
  assert.equal(show('1.9.0', { latest: '1.10.0', message: '  ' }).message, null);
});
