// Tests for replies in The Confessional: lib/confessionModel.ts and the
// notification routes.
//
// Run: node --test lib/__tests__/confessionReplies.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const lib = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'replies-'));
const build = (name, into, edit = (s) => s) => {
  writeFileSync(join(dir, `${into}.mjs`), ts.transpileModule(edit(readFileSync(join(lib, `${name}.ts`), 'utf8')), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText);
  return import(pathToFileURL(join(dir, `${into}.mjs`)).href);
};
const m = await build('confessionModel', 'model');
const routes = await build('notificationRoutes', 'routes');

const reply = (replyId, extra = {}) => m.readReply({ replyId, author: { type: 'character', label: 'Bear 2', characterKey: 'bear' }, body: 'Hi', ...extra });


test('every character has a drawing under the server\'s key', () => {
  const art = readFileSync(join(lib, '..', 'components', 'lounge', 'characterArt.ts'), 'utf8');
  const keys = 'bear fox book rose owl bunny black_cat hedgehog bookmark quill lantern reading_glasses library_key teacup candle blanket slippers cocoa armchair love_letter locket moon champagne cupcake'.split(' ');
  assert.deepEqual(Object.keys(m.CHARACTERS), keys);
  for (const k of keys) assert.match(art, new RegExp(`^  ${k}: '<`, 'm'));
});

test('characters are in colour on cream with a gold ring; the mask stays black on gold', () => {
  const read = (f) => readFileSync(join(lib, '..', 'components', 'lounge', f), 'utf8');
  const art = read('characterArt.ts');
  assert.match(art, /CIRCLE = '#FDFAF6'/);
  const drawings = art.match(/^  \w+: '.*',$/gm);
  assert.equal(drawings.length, 24);
  // Nothing left uncoloured, and no gold or black from the first version.
  for (const d of drawings) assert.doesNotMatch(d, /#C4A882|#000|<(path|circle|ellipse|rect)(?![^>]*#)/);
  assert.match(read('AnonymousAvatar.tsx'), /#C4A882/);
});

test('a confession: anything missing or odd is the safe reading', () => {
  assert.equal(m.readTalk({ sk: 'a' }), null);
  const t = m.readTalk({ sk: 'a', promptId: 'p', kind: 'x', replyState: 'x', replyCount: '3', canEdit: 'yes' });
  assert.deepEqual([t.kind, t.replyState, t.replyCount, t.canEdit, t.reactions], ['vent', 'off', 0, false, []]);
});

test('only a member ever carries a userId or photo', () => {
  const extra = { userId: 'u1', avatarUrl: 'https://x/y.jpg' };
  for (const type of ['op', 'character']) {
    const w = m.readWho({ type, characterKey: 'fox', ...extra });
    assert.deepEqual([w.userId, w.avatarUrl], [null, null]);
  }
  assert.equal(m.readWho({ type: 'member', label: 'Ana', ...extra }).userId, 'u1');
  assert.equal(m.readWho({ type: 'op' }).label, 'Original Poster');
  assert.equal(m.readWho({ type: 'character', characterKey: 'black_cat' }).label, 'Black Cat');
  assert.equal(m.readWho(null), null);
});

test('no identity means they still have to choose', () => {
  assert.equal(m.readMe({ canReply: true, identity: null }).identity, null);
  assert.equal(m.readMe({}).canReply, false);
});

test('quotes: a reply, a deleted one, a hidden one', () => {
  assert.equal(reply('1').replyTo, null);
  assert.deepEqual(reply('2', { replyTo: { replyId: '1', label: 'Fox', snippet: 'Hi' } }).replyTo, { kind: 'quote', label: 'Fox', snippet: 'Hi', replyId: '1' });
  assert.equal(reply('3', { replyTo: { deleted: true } }).replyTo.kind, 'deleted');
  assert.equal(reply('4', { replyTo: { hidden: true } }).replyTo.kind, 'hidden');
});

test('a removed reply leaves the quotes of it too', () => {
  const list = [reply('1'), reply('2', { replyTo: { replyId: '1', label: 'Bear 2', snippet: 'Hi' } }), reply('3')];
  const after = m.withoutReplies(list, (r) => r.replyId === '1', 'hidden');
  assert.deepEqual(after.map((r) => r.replyId), ['2', '3']);
  assert.deepEqual(after[0].replyTo, { kind: 'hidden', replyId: '1' });
  assert.equal(m.withoutReplies(list, () => false, 'deleted'), list);
});

test('error codes', () => {
  for (const c of ['CHOOSE_IDENTITY', 'REPLIES_CLOSED', 'READ_ONLY', 'NOT_AVAILABLE']) {
    assert.equal(m.talkCode({ code: c, message: 'x' }), c);
    assert.equal(m.talkCode({ error: c }), c);
  }
  assert.equal(m.talkCode({ code: 'OTHER' }), null);
  assert.equal(m.talkCode(null), null);
});

test('past: ended, or its time has come', () => {
  const now = Date.parse('2027-01-10T00:00:00Z');
  assert.equal(m.isPast({ replyState: 'ended', movesToPastAt: null }, now), true);
  assert.equal(m.isPast({ replyState: 'off', movesToPastAt: '2027-01-09T00:00:00Z' }, now), true);
  assert.equal(m.isPast({ replyState: 'open', movesToPastAt: '2027-01-11T00:00:00Z' }, now), false);
});

test('coming back refreshes the first page and keeps the later ones', () => {
  const t = (sk, content = '') => m.readTalk({ sk, promptId: 'p', content });
  const shown = ['1', '2', '3', '4'].map((sk) => t(sk));
  // "0" is new, "1" was deleted, "2" changed.
  const first = [t('0'), t('2', 'new')];
  assert.deepEqual(m.refreshFirstPage(shown, first, true).map((x) => x.sk), ['0', '2', '3', '4']);
  assert.equal(m.refreshFirstPage(shown, first, true)[1].content, 'new');
  assert.deepEqual(m.refreshFirstPage(shown, first, false).map((x) => x.sk), ['0', '2']);
});

test('a confession reply notification opens its landing route, only when on', () => {
  const data = { type: 'lounge_post_reply', promptId: 'prompt-1', submissionSk: 'SUB#a b', replyId: 'r1' };
  const route = routes.routeForNotification(data);
  assert.equal(route, '/(tabs)/lounge/post?promptId=prompt-1&submissionSk=SUB%23a%20b&replyId=r1');
  assert.equal(routes.routeForNotification({ type: 'lounge_post_reply' }), '/(tabs)/lounge');
  // The Lounge's own reply notifications are as before.
  for (const r of [routes]) {
    assert.equal(r.routeForNotification({ type: 'lounge_reply', threadId: 'THREAD#1', replyId: 'r' }), '/(tabs)/lounge/reply?threadId=THREAD%231&replyId=r');
  }
  assert.equal(routes.routeParam('SUB%23a'), 'SUB#a');
  assert.equal(routes.routeParam(['50%']), '50%');
});
