// Tests for the AWS switch for confession replies: lib/repliesSwitch.ts.
//
// Run: node --test lib/__tests__/repliesSwitch.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const lib = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'switch-'));
writeFileSync(join(dir, 'stub.mjs'), `
export const useCallback = (f) => f, useState = (v) => [v, () => {}], useSyncExternalStore = (s, g) => g(), useFocusEffect = () => {}, AppState = {};
export const calls = []; export let next = async () => ({});
export const setNext = (f) => { next = f; };
export const apiGet = (u) => { calls.push(u); return next(); };`);
const js = ts.transpileModule(readFileSync(join(lib, 'repliesSwitch.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText.replace(/from '(react|react-native|expo-router|\.\/api)'/g, "from './stub.mjs'");
writeFileSync(join(dir, 'switch.mjs'), js);
const stub = await import(pathToFileURL(join(dir, 'stub.mjs')).href);
const s = await import(pathToFileURL(join(dir, 'switch.mjs')).href);
const ask = async (answer, keep) => { stub.setNext(answer); await s.checkReplies(keep); return s.repliesState().on; };
const fail = async () => { throw new Error('offline'); };

test('only true turns replies on', async () => {
  for (const [answer, want] of [[{ repliesOn: true }, true], [{ repliesOn: false }, false], [{}, false], [null, false], [{ repliesOn: 'true' }, false], [{ repliesOn: 1 }, false]]) {
    s.resetReplies();
    assert.equal(s.repliesState().on, null);
    assert.equal(await ask(async () => answer), want, JSON.stringify(answer));
    assert.equal(s.repliesState().message, null);
  }
});

test('a failed request is off, and turning it on or off in AWS is seen next time', async () => {
  assert.equal(await ask(async () => ({ repliesOn: true })), true);
  assert.equal(await ask(fail), false);
  assert.equal(await ask(async () => ({ repliesOn: true })), true);
  assert.equal(await ask(async () => ({ repliesOn: false })), false);
});

test('back in the app before the phone is online: what is open stays', async () => {
  await ask(async () => ({ repliesOn: true }));
  assert.equal(await ask(fail, true), true);
  assert.equal(await ask(async () => ({ repliesOn: false }), true), false);
  s.resetReplies();
  assert.equal(await ask(fail, true), false);
});

test('a refusal wins over an older answer still on its way, and carries its message', async () => {
  s.resetReplies();
  let answer;
  stub.setNext(() => new Promise((r) => { answer = r; }));
  const p = s.checkReplies();
  s.turnRepliesOff('Replies are resting.');
  answer({ repliesOn: true });
  await p;
  assert.deepEqual(s.repliesState(), { on: false, message: 'Replies are resting.' });
  s.clearRepliesMessage();
  assert.deepEqual(s.repliesState(), { on: false, message: null });
});

test('no answer: off after 5 seconds, then asked afresh', async () => {
  s.resetReplies();
  mock.timers.enable({ apis: ['setTimeout'] });
  stub.setNext(() => new Promise(() => {}));
  const waited = s.checkReplies();
  mock.timers.tick(4999);
  assert.equal(s.repliesState().on, null);
  mock.timers.tick(1);
  assert.equal(s.repliesState().on, false);
  await waited;
  mock.timers.reset();
  assert.equal(await ask(async () => ({ repliesOn: true })), true);
});

test('drafts are kept, and dropped when the account changes', () => {
  s.keepDraft('a', 'Half a reply');
  s.keepDraft('b', 'x');
  s.keepDraft('b', null);
  assert.deepEqual([s.draftFor('a'), s.draftFor('b')], ['Half a reply', null]);
  s.resetReplies();
  assert.deepEqual([s.draftFor('a'), s.repliesState().on], [null, null]);
});
