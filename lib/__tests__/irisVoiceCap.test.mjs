// Tests for lib/irisVoiceCap.ts: what the chat shows when the weekly voice
// cap ends voice mode.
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
const src = readFileSync(join(here, '..', 'irisVoiceCap.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'iris-cap-')), 'irisVoiceCap.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { withVoiceCapNotice, VOICE_CAP_NOTICE, VOICE_INTERRUPTED_NOTICE } = await import(pathToFileURL(out).href);

const iris = (id, text) => ({ id, role: 'iris', text });
const user = (id, text) => ({ id, role: 'user', text });
const make = (text) => iris('new', text);

test('the notice is the agreed wording', () => {
  assert.equal(VOICE_CAP_NOTICE, 'Voice conversations return next week.');
});

test('the left-the-app notice is the agreed wording (no final punctuation)', () => {
  assert.equal(
    VOICE_INTERRUPTED_NOTICE,
    'Your chat with Iris was interrupted when you left the app. Tap her to keep talking',
  );
});

test('goodbye already in the chat (normal turn): it gets the notice, nothing is added', () => {
  const chat = [iris('i0', 'Hi!'), user('u1', 'One more?'), iris('i1', 'Bye for now!')];
  const got = withVoiceCapNotice(chat, null, make);
  assert.equal(got.length, 3);
  assert.equal(got[2].voiceCapNotice, true);
  assert.equal(got[2].text, 'Bye for now!');
  assert.equal(got[0].voiceCapNotice, undefined);
});

test('goodbye not in the chat (no transcript): added as her last message, with the notice', () => {
  const chat = [iris('i0', 'Hi!'), user('u1', 'Hello'), iris('i1', 'Lovely!')];
  const got = withVoiceCapNotice(chat, '  Talk soon!  ', make);
  assert.equal(got.length, 4);
  assert.deepEqual(got[3], { id: 'new', role: 'iris', text: 'Talk soon!', voiceCapNotice: true });
  assert.equal(got[2].voiceCapNotice, undefined);
});

test('no goodbye text at all: the notice goes under her last message', () => {
  const chat = [iris('i0', 'Hi!'), user('u1', 'Hello')];
  const got = withVoiceCapNotice(chat, null, make);
  assert.equal(got[0].voiceCapNotice, true);
  assert.equal(got.length, 2);
  assert.equal(withVoiceCapNotice(chat, '   ', make).length, 2);
});

test('shown once: a second cap event changes nothing', () => {
  const once = withVoiceCapNotice([iris('i0', 'Hi!'), iris('i1', 'Bye!')], null, make);
  assert.equal(withVoiceCapNotice(once, 'Bye again!', make), once);
});

test('the original messages are not modified', () => {
  const chat = [iris('i0', 'Bye!')];
  withVoiceCapNotice(chat, null, make);
  assert.equal(chat[0].voiceCapNotice, undefined);
});
