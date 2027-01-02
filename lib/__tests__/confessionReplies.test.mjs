// Tests for lib/confessionReplies.ts: names, characters and the made-up calls.
//
// Run: node --test lib/__tests__/confessionReplies.test.mjs
globalThis.__DEV__ = true;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'confessionReplies.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'replies-')), 'confessionReplies.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const m = await import(pathToFileURL(out).href);

test('the switch is off', () => assert.equal(m.REPLIES_ON, false));

test('24 characters, each once, then again as "Bear 2"', () => {
  const taken = [];
  for (let i = 0; i < 49; i++) taken.push(m.pickCharacter(taken));
  const labels = taken.map(m.whoLabel);
  assert.equal(new Set(labels).size, 49);
  assert.ok(labels.slice(0, 24).every((l) => !/\d/.test(l)));
  assert.ok(labels.slice(24, 48).every((l) => / 2$/.test(l)));
  assert.match(labels[48], / 3$/);
  assert.equal(m.whoLabel({ kind: 'poster' }), 'Original Poster');
});

test('the first reply settles how they appear', async () => {
  const first = await m.sendReply('new', 'One', 'character');
  const second = await m.sendReply('new', 'Two', 'name');
  assert.equal(first.who.kind, 'character');
  assert.deepEqual(second.who, first.who);
  const mine = await m.sendReply('mine', 'Thanks', 'name');
  assert.equal(m.whoLabel(mine.who), 'Original Poster');
});

test('no replies when closed, past or just venting; only the poster closes', async () => {
  for (const id of ['closed', 'past-advice', 'venting']) await assert.rejects(m.sendReply(id, 'x', 'name'));
  await assert.rejects(m.setRepliesOpen('advice', false));
  await m.setRepliesOpen('mine', false);
  await assert.rejects(m.sendReply('mine', 'x', null));
  await m.setRepliesOpen('mine', true);
  await m.sendReply('mine', 'x', null);
});

test('the main page and past confessions split at 7 days', async () => {
  const week = 7 * 24 * 3600000;
  for (const past of [false, true]) {
    const list = await m.loadTalks(past);
    assert.ok(list.length > 0);
    assert.ok(list.every((t) => (Date.now() - Date.parse(t.createdAt) >= week) === past));
  }
});
