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
  assert.equal(m.IRIS_HEADER_LABEL, 'Your Reading Companion');
  assert.equal(m.IRIS_HEADER_AI_LINE, 'AI, not a person');
  assert.equal(m.IRIS_HEADER_A11Y, 'Iris. AI, not a person.');
  assert.equal(m.IRIS_AI_REMINDER, 'Reminder: Iris is AI, not a person.');
  assert.equal(m.AI_COMPANION_NOTE,
    'Between Covers includes Iris, an AI companion. AI companions may not be suitable for some minors.');
});

test('nothing due when a chat is opened, on any day', () => {
  assert.equal(m.reminderDue(at(28, 9), at(28, 9)), false);
  assert.equal(m.reminderDue(at(29, 0, 5), at(29, 0, 5)), false);
});

test('three hours after opening or the last reminder: due, not before', () => {
  assert.equal(m.reminderDue(at(28, 9), at(28, 11, 59)), false);
  assert.equal(m.reminderDue(at(28, 9), at(28, 12)), true);
  assert.equal(m.reminderDue(at(28, 12), at(28, 14, 59)), false);
  assert.equal(m.reminderDue(at(28, 12), at(28, 15)), true);
});

test('midnight alone does not make it due', () => {
  assert.equal(m.reminderDue(at(28, 23, 55), at(29, 0, 5)), false);
});

test('clock moved back: due', () => {
  assert.equal(m.reminderDue(at(29, 9), at(28, 9)), true);
});
