// Tests for lib/irisAiNotice.ts: the "Iris is AI" wording and when the
// reminder is due.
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
const src = readFileSync(join(here, '..', 'irisAiNotice.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'iris-ai-')), 'irisAiNotice.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const m = await import(pathToFileURL(out).href);

const at = (day, h, min = 0) => new Date(2026, 11, day, h, min).getTime();

test('the notices are the agreed wording', () => {
  assert.equal(m.IRIS_HEADER_LINE, 'Your AI Reading Companion');
  assert.equal(m.IRIS_AI_LINE, 'Iris is AI, not a person');
  assert.equal(m.IRIS_AI_REMINDER, 'Reminder: Iris is AI, not a person.');
  assert.equal(m.AI_COMPANION_NOTE,
    'Between Covers includes Iris, an AI companion. AI companions may not be suitable for some minors.');
});

test('never shown: due', () => {
  assert.equal(m.reminderDueOnOpen(null, at(28, 9)), true);
  assert.equal(m.reminderDueInChat(null, at(28, 9)), true);
});

test('opened again the same day, under three hours: not due', () => {
  assert.equal(m.reminderDueOnOpen(at(28, 9), at(28, 11, 59)), false);
});

test('three hours into a chat: due, not before', () => {
  assert.equal(m.reminderDueInChat(at(28, 9), at(28, 11, 59)), false);
  assert.equal(m.reminderDueInChat(at(28, 9), at(28, 12)), true);
});

test('first chat of a new day: due even minutes after the last one', () => {
  assert.equal(m.reminderDueOnOpen(at(28, 23, 55), at(29, 0, 5)), true);
  assert.equal(m.reminderDueInChat(at(28, 23, 55), at(29, 0, 5)), false);
});

test('clock moved back: due', () => {
  assert.equal(m.reminderDueInChat(at(29, 9), at(28, 9)), true);
});

test('unreadable saved time counts as never shown', () => {
  for (const raw of [null, '', 'abc', '0', '-5']) assert.equal(m.parseShownAt(raw), null);
  assert.equal(m.parseShownAt('1700000000000'), 1700000000000);
});
