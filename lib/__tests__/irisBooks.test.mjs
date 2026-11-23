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
const { normalizeIrisBooks, addSessionBooks, MAX_IRIS_BOOKS, MAX_SESSION_BOOKS } = await import(pathToFileURL(out).href);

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

// ── Voice-mode tray (addSessionBooks) ──

const ids = (books) => books.map((b) => b.workId);

test(`the tray keeps up to ${MAX_SESSION_BOOKS} books`, () => {
  assert.equal(MAX_SESSION_BOOKS, 10);
});

test("a reply's books go to the front of the tray, in reply order", () => {
  let tray = addSessionBooks([], [book(1), book(2)]);
  assert.deepEqual(ids(tray), ['w1', 'w2']);
  tray = addSessionBooks(tray, [book(3), book(4)]);
  assert.deepEqual(ids(tray), ['w3', 'w4', 'w1', 'w2']);
});

test('a book recommended again moves to the front instead of appearing twice', () => {
  const tray = addSessionBooks([book(1), book(2), book(3)], [book(3, { title: 'Again' })]);
  assert.deepEqual(ids(tray), ['w3', 'w1', 'w2']);
  assert.equal(tray[0].title, 'Again');
});

test('duplicates within one reply are kept once', () => {
  assert.deepEqual(ids(addSessionBooks([], [book(1), book(1), book(2)])), ['w1', 'w2']);
});

test('the oldest books drop off past the cap', () => {
  let tray = [];
  for (let n = 1; n <= 12; n++) tray = addSessionBooks(tray, [book(n)]);
  assert.equal(tray.length, MAX_SESSION_BOOKS);
  assert.deepEqual(ids(tray), ['w12', 'w11', 'w10', 'w9', 'w8', 'w7', 'w6', 'w5', 'w4', 'w3']);
  assert.deepEqual(ids(addSessionBooks([book(1), book(2)], [book(3)], 2)), ['w3', 'w1']);
});

test('a reply with no books leaves the tray as it was', () => {
  const tray = [book(1)];
  assert.equal(addSessionBooks(tray, []), tray);
});
