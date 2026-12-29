// Tests for lib/linesModel.ts: what Between the Lines shows for what the
// server sends, and the locking and jump rules.
//
// Run: node --test lib/__tests__/linesModel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'linesModel.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'lines-')), 'linesModel.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const m = await import(pathToFileURL(out).href);

const book = { workId: 'w1', title: 'T', author: 'A', coverUrl: null };
// `open` chapters unlocked out of ten.
const chapters = (open) => Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, label: `Chapter ${i}`, locked: i >= open, noteCount: i }));
const answer = (extra = {}) => ({ enabled: true, book, chapters: chapters(2), progress: { chapterId: 'c1' }, tappedOut: null, ...extra });

test('off, unset or malformed answers all count as off', () => {
  for (const raw of [undefined, null, 'x', {}, { enabled: false }, { enabled: 'true', book, chapters: chapters(1) },
    answer({ chapters: [] }), answer({ book: null }), answer({ chapters: 'x' })]) {
    assert.deepEqual(m.normalizeLines(raw), { enabled: false });
  }
});

test('a chapter is locked unless the server says it is not', () => {
  const res = m.normalizeLines(answer({ chapters: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', locked: false }] }));
  assert.deepEqual(res.chapters.map((c) => c.locked), [true, false]);
});

test('locked chapters carry a label and a count, nothing else', () => {
  const res = m.normalizeLines(answer({ chapters: [{ id: 'a', label: 'A', locked: true, noteCount: 6, tapOutCount: 2, notes: ['x'] }] }));
  assert.deepEqual(res.chapters[0], { id: 'a', label: 'A', locked: true, noteCount: 6 });
});

test('count lines', () => {
  const line = (locked, noteCount) => m.chapterCountLine({ id: 'a', label: 'A', locked, noteCount });
  assert.equal(line(true, 6), '6 reactions waiting');
  assert.equal(line(true, 1), '1 reaction waiting');
  assert.equal(line(true, 0), null);
  assert.equal(line(false, 1), '1 note');
  assert.equal(line(false, 0), 'Be the first to share');
});

test('Prologue and Epilogue read as "the ..." inside a sentence, other labels as they are', () => {
  assert.equal(m.chapterInSentence('Prologue'), 'the Prologue');
  assert.equal(m.chapterInSentence('Epilogue '), 'the Epilogue');
  for (const label of ['Chapter 1', 'Epilogue 2', 'The Epilogue', 'Part One']) assert.equal(m.chapterInSentence(label), label);
});

test('The Final Word stays apart from the chapters, locked unless the server says open', () => {
  const final = { id: 'final', label: 'The Final Word', locked: false, noteCount: 2 };
  const on = m.normalizeLines(answer({ finalWord: final }));
  assert.deepEqual(on.finalWord, final);
  assert.equal(on.chapters.some((c) => c.id === m.FINAL_WORD_ID), false);
  assert.equal(m.normalizeLines(answer({ finalWord: { id: 'final', label: 'The Final Word' } })).finalWord.locked, true);
  assert.equal(m.normalizeLines(answer()).finalWord, null);
});

test('the spice reasons are read, and sit before Something else', () => {
  assert.deepEqual(m.TAP_OUT_REASONS.slice(-3).map((r) => r.value), ['TOO_SPICY', 'NOT_SPICY_ENOUGH', 'OTHER']);
  assert.equal(m.reasonLabel('NOT_SPICY_ENOUGH'), 'Not spicy enough');
});

test('jumping ahead asks only past three chapters', () => {
  assert.equal(m.asksBeforeJump(chapters(2), 'c4'), false); // three ahead
  assert.equal(m.asksBeforeJump(chapters(2), 'c5'), true); // four ahead
  assert.equal(m.asksBeforeJump(chapters(2), 'c0'), false); // back
  assert.equal(m.asksBeforeJump(chapters(0), 'c2'), false); // no place yet
  assert.equal(m.asksBeforeJump(chapters(0), 'c3'), true);
  assert.equal(m.asksBeforeJump(chapters(2), 'gone'), false);
});

test('reactions toggle and disappear at zero', () => {
  const added = m.toggleReaction([], '🔥');
  assert.deepEqual(added, [{ emoji: '🔥', count: 1, reactedByMe: true }]);
  assert.deepEqual(m.toggleReaction(added, '🔥'), []);
  assert.deepEqual(m.toggleReaction([{ emoji: '🔥', count: 3, reactedByMe: false }], '🔥'), [{ emoji: '🔥', count: 4, reactedByMe: true }]);
});

test('a new note goes first, after Iris’s', () => {
  const n = (noteId, kind) => ({ noteId, kind });
  const ids = (list) => m.addNewNote(list, n('new', 'community')).map((x) => x.noteId);
  assert.deepEqual(ids([n('i1', 'iris'), n('i2', 'iris'), n('a', 'community')]), ['i1', 'i2', 'new', 'a']);
  assert.deepEqual(ids([n('a', 'tappedOut'), n('new', 'community')]), ['new', 'a']);
  assert.deepEqual(ids([n('i1', 'iris')]), ['i1', 'new']);
  assert.deepEqual(ids([]), ['new']);
});

test('notes: unknown kinds are dropped, a reason only shows on tapped-out notes', () => {
  const page = m.normalizeNotesPage({ notes: [
    { noteId: '1', kind: 'community', body: 'x', reason: 'TOO_SLOW' },
    { noteId: '2', kind: 'tappedOut', reason: 'TOO_SLOW' },
    { noteId: '3', kind: 'mystery' }, null,
  ], nextKey: 'k' });
  assert.deepEqual(page.notes.map((n) => [n.noteId, n.reason, n.body]), [['1', null, 'x'], ['2', 'TOO_SLOW', null]]);
  assert.equal(page.nextKey, 'k');
  assert.equal(m.mergeNotes(page.notes, page.notes).length, 2);
});
