// Tests for lib/confessions.ts: support links, "share again" and refusals.
//
// Run: node --test lib/__tests__/confessions.test.mjs
process.env.TZ = 'America/Chicago';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'confessions.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'confessions-')), 'confessions.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { parseSupport, linkDetail, shareAgainText, refusalMessage } = await import(pathToFileURL(out).href);

const HELP = { label: 'Find help near you', url: 'https://findahelpline.com' };
// The time's space can be a narrow one, depending on the engine.
const again = (at, now) => shareAgainText(at, new Date(now))?.replace(/\s/g, ' ') ?? null;

test('no support, or nothing usable in it, is no support view', () => {
  for (const v of [undefined, null, 'x', {}, { actions: [] }, { actions: [{ label: 'Call' }] },
    { actions: [{ label: 'x', url: 'javascript:alert(1)' }] }]) assert.equal(parseSupport(v), null);
});

test('support keeps good links and drops bad ones', () => {
  const s = parseSupport({
    countryName: null, actions: [{ label: 'Call 988', url: 'tel:988' }, { label: '', url: 'tel:1' }, null],
    emergency: null, moreHelp: HELP,
  });
  assert.deepEqual(s, { countryName: null, actions: [{ label: 'Call 988', url: 'tel:988' }], emergency: null, moreHelp: HELP, before: [], note: null, after: [] });
});

test('the message in parts: blank or odd parts are dropped', () => {
  const s = parseSupport({ moreHelp: HELP, before: ['One.', ' ', 5, 'Two.'], note: ' Calls are free. ', after: ['Three.'] });
  assert.deepEqual([s.before, s.note, s.after], [['One.', 'Two.'], 'Calls are free.', ['Three.']]);
  const odd = parseSupport({ moreHelp: HELP, before: 'One.', note: null, after: {} });
  assert.deepEqual([odd.before, odd.note, odd.after], [[], null, []]);
});

test('a number missing from the label is shown', () => {
  assert.equal(linkDetail({ label: 'Call now', url: 'tel:988' }), '988');
  assert.equal(linkDetail({ label: 'Text the Crisis Line', url: 'sms:741741?body=HOME' }), '741741');
  assert.equal(linkDetail({ label: 'Call the hotline', url: 'tel:+639178998727' }), '+639178998727');
  // 988 inside another number isn't 988.
  assert.equal(linkDetail({ label: 'Open 1988 to 2020', url: 'tel:988' }), '988');
  assert.equal(linkDetail({ label: 'Call line 24/7', url: 'tel:24' }), null);
});

test('a number already in the label is not repeated', () => {
  assert.equal(linkDetail({ label: 'Call 988', url: 'tel:988' }), null);
  assert.equal(linkDetail({ label: 'Call 0917-899-8727', url: 'tel:+639178998727' }), null);
  assert.equal(linkDetail({ label: 'Call 0919-057-1553 (Smart/TNT)', url: 'tel:09190571553' }), null);
});

test('a web address missing from the label is shown', () => {
  assert.equal(linkDetail(HELP), 'findahelpline.com');
  assert.equal(linkDetail({ label: 'Visit findahelpline.com', url: 'https://www.findahelpline.com/x' }), null);
});

test('share again: midnight for them', () => {
  assert.equal(again('2027-01-03T06:00:00Z', '2027-01-02T20:00:00Z'), 'You can share again at midnight.');
  // Across a month end and a clock change.
  assert.equal(again('2027-02-01T06:00:00Z', '2027-02-01T01:00:00Z'), 'You can share again at midnight.');
  assert.equal(again('2027-03-15T05:00:00Z', '2027-03-14T18:00:00Z'), 'You can share again at midnight.');
});

test('share again: tomorrow only when it is tomorrow for them', () => {
  assert.equal(again('2027-01-02T20:00:00Z', '2027-01-02T15:00:00Z'), 'You can share again after 2:00 PM.');
  assert.equal(again('2027-01-03T07:00:00Z', '2027-01-02T20:00:00Z'), 'You can share again after 1:00 AM tomorrow.');
  assert.equal(again('2027-01-03T18:00:00Z', '2027-01-02T20:00:00Z'), 'You can share again after 12:00 PM tomorrow.');
  assert.equal(again('2027-02-01T20:00:00Z', '2027-02-01T05:00:00Z'), 'You can share again after 2:00 PM tomorrow.');
});

test('share again: missing, odd or past times keep the older wording', () => {
  for (const v of [undefined, null, '', 'soon', 5]) assert.equal(again(v, '2027-01-02T20:00:00Z'), null);
  assert.equal(again('2027-01-02T19:00:00Z', '2027-01-02T20:00:00Z'), null);
});

test('a second post the same day says when they can share again', () => {
  const now = new Date('2027-01-02T15:00:00Z');
  const say = (nextPostAt, code = 'ALREADY_POSTED_TODAY') =>
    refusalMessage(409, { message: "You've already shared today's confession.", code, nextPostAt }, now).replace(/\s/g, ' ');
  assert.equal(say('2027-01-02T20:00:00Z'), 'You can share again after 2:00 PM.');
  assert.equal(say('2027-01-03T06:00:00Z'), 'You can share again at midnight.');
  // No usable time, or another refusal: the server's words.
  assert.equal(say(null), "You've already shared today's confession.");
  assert.equal(say('2027-01-02T20:00:00Z', 'OTHER'), "You've already shared today's confession.");
});

test("a refusal shows the server's message; trouble doesn't", () => {
  const body = { message: 'You already shared today.' };
  assert.equal(refusalMessage(409, body), 'You already shared today.');
  assert.equal(refusalMessage(429, { error: 'One a day, please.' }), 'One a day, please.');
  assert.equal(refusalMessage(500, body), null);
  assert.equal(refusalMessage(401, body), null);
  assert.equal(refusalMessage(null, body), null);
  assert.equal(refusalMessage(403, { message: 'Forbidden' }), null);
  assert.equal(refusalMessage(409, { error: 'ALREADY_SUBMITTED' }), null);
  assert.equal(refusalMessage(400, null), null);
});
