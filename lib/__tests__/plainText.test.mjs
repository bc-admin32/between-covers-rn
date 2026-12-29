// Tests for lib/plainText.ts.
//
// Run: node --test lib/__tests__/plainText.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const src = readFileSync(new URL('../plainText.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { withoutBold } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test('bold markers go, the words and other asterisks stay', () => {
  assert.equal(withoutBold('**Welcome** to **the book**!'), 'Welcome to the book!');
  assert.equal(withoutBold('Cut off **mid'), 'Cut off mid');
  assert.equal(withoutBold('***Both***'), 'Both');
  assert.equal(withoutBold('*sigh* 5 * 3'), '*sigh* 5 * 3');
});
