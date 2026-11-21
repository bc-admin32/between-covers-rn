// Tests for lib/irisBooks.ts: what the book cards under Iris's replies get
// from whatever the Lambdas send as `books`.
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
const src = readFileSync(join(here, '..', 'irisBooks.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'iris-books-')), 'irisBooks.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { normalizeIrisBooks, MAX_IRIS_BOOKS } = await import(pathToFileURL(out).href);

const book = (n, extra = {}) => ({ workId: `w${n}`, title: `Title ${n}`, author: `Author ${n}`, coverUrl: `https://x/${n}.jpg`, ...extra });

test('missing or non-array books → no cards', () => {
  for (const raw of [undefined, null, 'books', 3, {}, { workId: 'w1', title: 't' }]) {
    assert.deepEqual(normalizeIrisBooks(raw), []);
  }
});

test('well-formed books pass through in order', () => {
  assert.deepEqual(normalizeIrisBooks([book(1), book(2)]), [book(1), book(2)]);
});

test(`at most ${MAX_IRIS_BOOKS}, in reply order`, () => {
  const got = normalizeIrisBooks([book(1), book(2), book(3), book(4), book(5)]);
  assert.deepEqual(got.map((b) => b.workId), ['w1', 'w2', 'w3']);
});

test('entries without a workId or title are dropped', () => {
  const got = normalizeIrisBooks([
    null, 'x', { title: 'No id' }, { workId: 'w9' }, { workId: '  ', title: 'Blank id' }, book(1),
  ]);
  assert.deepEqual(got, [book(1)]);
});

test('duplicate workIds keep the first', () => {
  const got = normalizeIrisBooks([book(1), book(1, { title: 'Again' }), book(2)]);
  assert.deepEqual(got.map((b) => [b.workId, b.title]), [['w1', 'Title 1'], ['w2', 'Title 2']]);
});

test('cover and author are optional; strings are trimmed; extra fields dropped', () => {
  const got = normalizeIrisBooks([
    { workId: ' w1 ', title: ' T ', author: 42, coverUrl: '', isbn: '123' },
    { workId: 'w2', title: 'U', coverUrl: null },
  ]);
  assert.deepEqual(got, [
    { workId: 'w1', title: 'T', author: '', coverUrl: null },
    { workId: 'w2', title: 'U', author: '', coverUrl: null },
  ]);
});
