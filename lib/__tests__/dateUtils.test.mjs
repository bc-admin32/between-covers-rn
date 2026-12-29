// Tests for lib/dateUtils.ts: the Lounge's week line.
//
// Run: node --test lib/__tests__/dateUtils.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const src = readFileSync(new URL('../dateUtils.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { formatWeekRange } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test('a week names the second month only when it changes', () => {
  assert.equal(formatWeekRange('2026-12-07', '2026-12-13'), 'December 7 – 13, 2026');
  assert.equal(formatWeekRange('2026-12-28', '2027-01-03'), 'December 28 – January 3, 2027');
  assert.equal(formatWeekRange('2027-03-29', '2027-04-04'), 'March 29 – April 4, 2027');
});
