// Tests for TurnDetector in lib/irisVoiceAudio.ts: when a spoken turn starts
// and when a pause ends it, on the iOS and Android tunings.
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
const src = readFileSync(join(here, '..', 'irisVoiceAudio.ts'), 'utf8');
const out = join(mkdtempSync(join(tmpdir(), 'iris-turn-')), 'irisVoiceAudio.mjs');
writeFileSync(out, ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { TurnDetector, IOS_SPEECH_TUNING, DEFAULT_SPEECH_TUNING, MIN_TURN_SPEECH_MS } = await import(pathToFileURL(out).href);

const CHUNK_MS = 100;
const SAMPLES = (16000 * CHUNK_MS) / 1000;

// One 100 ms chunk of 16-bit PCM whose RMS is `level` (0–1).
function chunk(level) {
  const bytes = new Uint8Array(SAMPLES * 2);
  const s = Math.round(level * 32767);
  for (let i = 0; i < SAMPLES; i++) { bytes[2 * i] = s & 0xff; bytes[2 * i + 1] = (s >> 8) & 0xff; }
  return bytes;
}

// Feeds `ms` of audio at `level`; returns the events that came out.
function feed(d, level, ms) {
  const events = [];
  for (let t = 0; t < ms; t += CHUNK_MS) {
    const ev = d.push(chunk(level));
    if (ev) events.push(ev);
  }
  return events;
}

const types = (events) => events.map((e) => e.type);
const LOUD = 0.05;

function listening(tuning) {
  const d = new TurnDetector(true, tuning);
  d.setMode('listening');
  return d;
}

test('a turn starts after 150 ms of speech, not 100 ms', () => {
  const d = listening(IOS_SPEECH_TUNING);
  assert.deepEqual(types(feed(d, LOUD, 100)), []);
  assert.deepEqual(types(feed(d, 0, 100)), []);
  assert.deepEqual(types(feed(d, LOUD, 200)), ['speechStart']);
});

test('iOS: a 1.3 s pause mid-sentence keeps the turn going; 1.4 s ends it', () => {
  const d = listening(IOS_SPEECH_TUNING);
  assert.deepEqual(types(feed(d, LOUD, 2000)), ['speechStart']);
  assert.deepEqual(types(feed(d, 0, 1300)), []);
  assert.deepEqual(types(feed(d, LOUD, 500)), []);
  const events = feed(d, 0, 1400);
  assert.deepEqual(types(events), ['turnEnd']);
  assert.equal(events[0].info.endedBy, 'silence');
  assert.equal(events[0].info.silenceWaitMs, 1400);
  assert.equal(events[0].info.longestPauseMs, 1300);
});

test('iOS: soft word endings between the release level and the threshold are not silence', () => {
  const d = listening(IOS_SPEECH_TUNING);
  const { speechThreshold } = d.getDiagnostics();
  const soft = speechThreshold * 0.75; // under the threshold, over 0.6 × it
  feed(d, LOUD, 2000);
  // Talking with soft endings and syllables (each under 500 ms) for 6 s.
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(types(feed(d, soft, 400)), []);
    assert.deepEqual(types(feed(d, LOUD, 300)), []);
  }
  // A soft ending, then a pause: the clock starts at the pause.
  assert.deepEqual(types(feed(d, soft, 400)), []);
  assert.deepEqual(types(feed(d, 0, 1300)), []);
  const events = feed(d, 0, 100);
  assert.deepEqual(types(events), ['turnEnd']);
  assert.equal(events[0].info.silenceWaitMs, 1400);
});

test('iOS: steady noise between the release level and the threshold still ends the turn', () => {
  const d = listening(IOS_SPEECH_TUNING);
  const { speechThreshold } = d.getDiagnostics();
  const noise = speechThreshold * 0.75;
  feed(d, LOUD, 2000);
  const events = feed(d, noise, 3000);
  assert.deepEqual(types(events), ['turnEnd']);
  // Past 500 ms the whole soft run counts, so it ends after the usual 1.4 s.
  assert.equal(events[0].info.silenceWaitMs, 1400);
  assert.equal(d.getMode(), 'paused');
});

test('iOS: a pause followed by noise in the soft band ends the turn', () => {
  const d = listening(IOS_SPEECH_TUNING);
  const { speechThreshold } = d.getDiagnostics();
  feed(d, LOUD, 2000);
  assert.deepEqual(types(feed(d, 0, 600)), []);
  // Noise starts mid-pause; the clock keeps the 600 ms and adds the noise run.
  const events = feed(d, speechThreshold * 0.75, 3000);
  assert.deepEqual(types(events), ['turnEnd']);
  assert.equal(events[0].info.silenceWaitMs, 1400);
});

test('iOS: a turn with under 1 s of speech waits 1.8 s', () => {
  const d = listening(IOS_SPEECH_TUNING);
  assert.deepEqual(types(feed(d, LOUD, 500)), ['speechStart']);
  assert.deepEqual(types(feed(d, 0, 1700)), []);
  const events = feed(d, 0, 100);
  assert.deepEqual(types(events), ['turnEnd']);
  assert.equal(events[0].info.silenceWaitMs, 1800);
});

test('iOS: speech after a short opening counts toward the 1 s', () => {
  const d = listening(IOS_SPEECH_TUNING);
  feed(d, LOUD, 500);
  assert.deepEqual(types(feed(d, 0, 1500)), []);   // hesitant opening, still waiting
  assert.deepEqual(types(feed(d, LOUD, 600)), []); // now 1.1 s of speech
  assert.deepEqual(types(feed(d, 0, 1400)), ['turnEnd']);
});

test('the release level never drops below 1.5 × the room noise', () => {
  // A release multiplier this low would put the release level at 0.0012;
  // the room-noise bound (1.5 × the starting floor of 0.004) keeps it at 0.006.
  const d = listening({ ...IOS_SPEECH_TUNING, releaseMultiplier: 0.1 });
  feed(d, LOUD, 2000);
  assert.deepEqual(types(feed(d, 0.005, 1400)), ['turnEnd']);
});

test('Android: unchanged — no hysteresis, 1 s ends every turn', () => {
  const d = listening(DEFAULT_SPEECH_TUNING);
  const { speechThreshold } = d.getDiagnostics();
  feed(d, LOUD, 2000);
  assert.deepEqual(types(feed(d, 0, 900)), []);
  assert.deepEqual(types(feed(d, 0, 100)), ['turnEnd']);

  // Just under the threshold is silence on Android.
  d.setMode('listening');
  feed(d, LOUD, 2000);
  assert.deepEqual(types(feed(d, speechThreshold * 0.9, 1000)), ['turnEnd']);

  // A short turn also ends after 1 s.
  d.setMode('listening');
  feed(d, LOUD, 300);
  assert.deepEqual(types(feed(d, 0, 1000)), ['turnEnd']);
});

test('barge-in starts a turn that already has the interrupt as speech', () => {
  const d = new TurnDetector(true, IOS_SPEECH_TUNING);
  d.setMode('speaking');
  assert.deepEqual(types(feed(d, 0.2, 200)), ['bargeIn']);
  assert.equal(d.getMode(), 'listening');
  assert.deepEqual(types(feed(d, 0.2, 800)), []); // 1 s of speech in all
  assert.deepEqual(types(feed(d, 0, 1400)), ['turnEnd']);
});

test('the turn still ends at the 60 s cap', () => {
  const d = listening(IOS_SPEECH_TUNING);
  const events = feed(d, LOUD, 61_000);
  assert.deepEqual(types(events), ['speechStart', 'turnEnd']);
  assert.equal(events[1].info.endedBy, 'maxLength');
});

test('a blip under 250 ms of speech is dropped and listening carries on', () => {
  for (const tuning of [DEFAULT_SPEECH_TUNING, IOS_SPEECH_TUNING]) {
    const d = listening(tuning);
    assert.deepEqual(types(feed(d, LOUD, 200)), ['speechStart']);
    const events = feed(d, 0, 2000);
    assert.deepEqual(types(events), ['turnDropped']);
    assert.equal(events[0].speechMs, 200);
    assert.equal(d.getMode(), 'listening');
    // The next real turn still gets through.
    assert.deepEqual(types(feed(d, LOUD, 600)), ['speechStart']);
    assert.deepEqual(types(feed(d, 0, 2000)), ['turnEnd']);
  }
});

test('a one-word answer (300 ms of speech) is sent', () => {
  assert.equal(MIN_TURN_SPEECH_MS, 250);
  for (const tuning of [DEFAULT_SPEECH_TUNING, IOS_SPEECH_TUNING]) {
    const d = listening(tuning);
    feed(d, LOUD, 300);
    assert.deepEqual(types(feed(d, 0, 2000)), ['turnEnd']);
  }
});

test('the pre-roll and quiet chunks do not count as speech', () => {
  const d = listening(DEFAULT_SPEECH_TUNING);
  feed(d, 0, 500);                 // fills the pre-roll with quiet
  feed(d, LOUD, 200);              // starts the turn: 200 ms of speech
  feed(d, 0, 300);                 // quiet inside the turn: not speech
  const events = feed(d, 0, 1000);
  assert.deepEqual(types(events), ['turnDropped']);
  assert.equal(events[0].speechMs, 200);
});
