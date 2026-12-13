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
const {
  TurnDetector, IOS_SPEECH_TUNING, DEFAULT_SPEECH_TUNING, MIN_TURN_SPEECH_MS, PcmFramer, FRAME_BYTES,
} = await import(pathToFileURL(out).href);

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

// ── PcmFramer: any delivery size → 100 ms frames ──

// `ms` of 16-bit PCM at `level`, as one buffer.
function pcm(level, ms) {
  const n = (16000 * ms) / 1000;
  const bytes = new Uint8Array(n * 2);
  const s = Math.round(level * 32767);
  for (let i = 0; i < n; i++) { bytes[2 * i] = s & 0xff; bytes[2 * i + 1] = (s >> 8) & 0xff; }
  return bytes;
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

test('a frame is 100 ms: 3,200 bytes', () => {
  assert.equal(FRAME_BYTES, 3200);
});

test('a 35,200-byte delivery (1.1 s) gives exactly 11 frames, nothing left over', () => {
  const f = new PcmFramer();
  const frames = f.push(new Uint8Array(35200));
  assert.equal(frames.length, 11);
  assert.ok(frames.every((fr) => fr.length === FRAME_BYTES));
  assert.equal(f.pendingBytes, 0);
});

test('remainders carry over, in order, and no byte is lost or split', () => {
  const f = new PcmFramer();
  const input = new Uint8Array(12345 * 2);           // odd sample count
  for (let i = 0; i < input.length; i++) input[i] = i % 251;
  const sizes = [1000, 5002, 3, 12800, 5885];        // uneven, odd byte counts; sums to the input
  const out = [];
  let o = 0;
  for (const n of sizes) { out.push(...f.push(input.subarray(o, o + n))); o += n; }
  assert.equal(o, input.length);
  assert.ok(out.every((fr) => fr.length === FRAME_BYTES));
  const total = out.length * FRAME_BYTES;
  assert.equal(total + f.pendingBytes, input.length);
  assert.deepEqual(concat(...out), input.subarray(0, total));
});

test('small deliveries are held until a whole frame is in', () => {
  const f = new PcmFramer();
  assert.equal(f.push(new Uint8Array(1600)).length, 0);
  assert.equal(f.pendingBytes, 1600);
  assert.equal(f.push(new Uint8Array(1600)).length, 1);
  assert.equal(f.pendingBytes, 0);
});

test('reset drops a held remainder', () => {
  const f = new PcmFramer();
  f.push(new Uint8Array(1000));
  f.reset();
  assert.equal(f.pendingBytes, 0);
  assert.equal(f.push(new Uint8Array(3200)).length, 1);
});

test('iOS: a word inside one 1.1 s delivery is missed whole but heard once sliced', () => {
  // 0.3 s at 0.015 then 0.8 s of quiet, delivered as one chunk. Averaged
  // over the chunk it reads ~0.008, under the 0.012 starting threshold.
  const chunk = concat(pcm(0.015, 300), pcm(0, 800));
  assert.equal(chunk.length, 35200);

  const whole = listening(IOS_SPEECH_TUNING);
  assert.equal(whole.push(chunk), null);

  const sliced = listening(IOS_SPEECH_TUNING);
  const events = new PcmFramer().push(chunk).map((fr) => sliced.push(fr)).filter(Boolean);
  assert.deepEqual(types(events), ['speechStart']);
});

test('sliced 1.1 s deliveries end a turn on the same pause rule as 100 ms chunks', () => {
  // ~2 s of speech then quiet, delivered 1.1 s at a time.
  const audio = concat(pcm(LOUD, 2000), pcm(0, 2400));
  const run = (sizes) => {
    const d = listening(IOS_SPEECH_TUNING);
    const f = new PcmFramer();
    const events = [];
    let o = 0;
    for (const n of sizes) {
      for (const fr of f.push(audio.subarray(o, o + n))) { const ev = d.push(fr); if (ev) events.push(ev); }
      o += n;
    }
    return events;
  };
  const big = run(Array.from({ length: 4 }, () => 35200));       // 4 × 1.1 s = 4.4 s
  const small = run(Array.from({ length: 44 }, () => FRAME_BYTES)); // 44 × 100 ms
  assert.deepEqual(types(big), ['speechStart', 'turnEnd']);
  assert.deepEqual(types(small), types(big));
  assert.equal(big[1].info.silenceWaitMs, small[1].info.silenceWaitMs);
  assert.equal(big[1].info.turnMs, small[1].info.turnMs);
});
