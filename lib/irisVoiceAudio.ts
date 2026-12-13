// Audio helpers for Iris voice mode: decode the recorder's PCM chunks, measure
// loudness, decide where a spoken turn starts and ends, and wrap the turn in a
// WAV header for POST /iris/voice. No React or native imports, so the turn
// logic can be tested on its own.

export const SAMPLE_RATE = 16000;
const BYTES_PER_MS = (SAMPLE_RATE * 2) / 1000; // 16-bit mono

// Tuning. RMS values are on a 0–1 scale (1 = full-scale 16-bit).
const MIN_SPEECH_RMS = 0.02;       // quietest level that counts as talking
const NOISE_FLOOR_MULTIPLIER = 3;  // talking must be this much louder than the room
const BARGE_IN_MULTIPLIER = 3;     // interrupting Iris needs this much more than talking
const MIN_BARGE_IN_RMS = 0.08;
const SPEECH_START_MS = 150;       // loud this long before a turn starts
const BARGE_IN_MS = 200;           // loud this long before Iris is interrupted
const END_SILENCE_MS = 1000;       // quiet this long ends the turn (Android; iOS waits longer, see IOS_SPEECH_TUNING)
// A turn with less speech than this so far ("So… um…") waits
// shortTurnEndSilenceMs instead, so a hesitant opening isn't sent on its own.
export const SHORT_TURN_SPEECH_MS = 1000;
export const MAX_TURN_MS = 60_000;
// A turn that ended in silence with less speech than this (chunks at or
// above the threshold; the pre-roll doesn't count) is a blip — a tap, a
// cough, a door — and is dropped instead of sent. One-word answers ("yes",
// "no") are longer than this. Turns cut off at MAX_TURN_MS are always sent.
export const MIN_TURN_SPEECH_MS = 250;
const PREROLL_MS = 500;            // audio kept from just before speech / interrupt
const TRAILING_SILENCE_KEPT_MS = 250; // of the end-of-turn silence, only this much is uploaded
// Upper bounds of the mid-turn pause buckets (pauses the speaker carried on
// after). On Android anything reaching END_SILENCE_MS ends the turn instead;
// iOS pauses of 1000 ms or more aren't bucketed (only longestPauseMs).
export const PAUSE_BUCKET_LIMITS_MS = [300, 500, 700, END_SILENCE_MS] as const;

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// RMS of little-endian 16-bit PCM, 0–1.
export function pcm16Rms(bytes: Uint8Array): number {
  const n = bytes.length >> 1;
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    let s = bytes[2 * i] | (bytes[2 * i + 1] << 8);
    if (s & 0x8000) s -= 0x10000;
    const f = s / 32768;
    sum += f * f;
  }
  return Math.sqrt(sum / n);
}

// RMS of float frames in -1..1 (expo-audio playback samples).
export function floatRms(frames: ArrayLike<number>): number {
  const n = frames.length;
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += frames[i] * frames[i];
  return Math.sqrt(sum / n);
}

// 16-bit mono PCM WAV. sampleRate defaults to the voice turn rate.
export function buildWav(chunks: Uint8Array[], sampleRate: number = SAMPLE_RATE): Uint8Array {
  const dataLen = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(44 + dataLen);
  const view = new DataView(out.buffer);
  const ascii = (off: number, s: string) => { for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i); };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);              // fmt chunk size
  view.setUint16(20, 1, true);               // PCM
  view.setUint16(22, 1, true);               // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);  // byte rate
  view.setUint16(32, 2, true);               // block align
  view.setUint16(34, 16, true);              // bits per sample
  ascii(36, 'data');
  view.setUint32(40, dataLen, true);
  let off = 44;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

// Drops whole chunks of the end-of-turn silence from the upload, keeping
// TRAILING_SILENCE_KEPT_MS so the last word isn't clipped. `silenceMs` is the
// quiet run at the end of `chunks`.
export function trimTrailingSilence(chunks: Uint8Array[], silenceMs: number): { chunks: Uint8Array[]; trimmedMs: number } {
  let dropMs = silenceMs - TRAILING_SILENCE_KEPT_MS;
  let end = chunks.length;
  let trimmedMs = 0;
  while (dropMs > 0 && end > 1) {
    const lastMs = chunks[end - 1].length / BYTES_PER_MS;
    if (lastMs > dropMs) break;
    end--;
    dropMs -= lastMs;
    trimmedMs += lastMs;
  }
  return { chunks: end === chunks.length ? chunks : chunks.slice(0, end), trimmedMs };
}

// listening: waiting for / recording the user's turn.
// paused:    a turn is being sent; mic audio is dropped.
// speaking:  Iris is playing; mic audio is only watched for an interrupt.
export type DetectorMode = 'listening' | 'paused' | 'speaking';

export type DetectorEvent =
  | { type: 'speechStart' }
  | { type: 'bargeIn' }
  | { type: 'turnEnd'; chunks: Uint8Array[]; info: TurnInfo }
  // Under MIN_TURN_SPEECH_MS of speech: not sent; still listening.
  | { type: 'turnDropped'; speechMs: number }
  | null;

// About one finished turn, for the voice_turn_timing event.
export type TurnInfo = {
  endedBy: 'silence' | 'maxLength';
  turnMs: number;         // audio in the turn as uploaded (after the trim)
  trimmedMs: number;      // end-of-turn silence left out of the upload
  silenceWaitMs: number;  // quiet time waited before the turn ended
  // Mid-turn pauses the speaker carried on after, counted by length:
  // <300, 300–500, 500–700, 700–1000 ms. The 500–700 and 700–1000 buckets
  // are what a shorter END_SILENCE_MS would start cutting off.
  pauses: number[];
  longestPauseMs: number;
};

// What counts as talking: the louder of a fixed minimum and a multiple of the
// measured room noise. Once the user is talking, a chunk only counts as
// silence below the release level: the louder of releaseMultiplier × that
// threshold and RELEASE_NOISE_FLOOR_MULTIPLIER × the room noise, so quiet word
// endings don't start the end-of-turn clock.
export type SpeechThresholdTuning = {
  minSpeechRms: number;
  noiseFloorMultiplier: number;
  releaseMultiplier: number;      // 1 = no hysteresis
  endSilenceMs: number;           // quiet this long ends the turn
  shortTurnEndSilenceMs: number;  // same, while the turn has < SHORT_TURN_SPEECH_MS of speech
};

const RELEASE_NOISE_FLOOR_MULTIPLIER = 1.5;
// Soft audio (between the release level and the threshold) is held as speech
// only this long in a row. Past it the whole soft run counts as silence, so
// steady room noise in that band can't hold a turn open.
export const SOFT_HOLD_MS = 500;

// Android (and the default): tuned with the voice-call mic source, which
// applies gain control. Unchanged: no hysteresis, 1 s wait for every turn.
export const DEFAULT_SPEECH_TUNING: SpeechThresholdTuning = {
  minSpeechRms: MIN_SPEECH_RMS,
  noiseFloorMultiplier: NOISE_FLOOR_MULTIPLIER,
  releaseMultiplier: 1,
  endSilenceMs: END_SILENCE_MS,
  shortTurnEndSilenceMs: END_SILENCE_MS,
};

// iOS: the raw iPhone mic (no gain control) can stay under Android's 0.02 at
// arm's length, so start lower and let the threshold follow the room noise.
// Starts at 0.012 (the initial floor of 0.004 × 3) and settles at 3× the
// measured floor, never below 0.006. Without gain control, word endings and
// soft syllables also dip under the threshold mid-sentence, so iOS uses
// hysteresis and waits longer before ending a turn.
export const IOS_SPEECH_TUNING: SpeechThresholdTuning = {
  minSpeechRms: 0.006,
  noiseFloorMultiplier: 3,
  releaseMultiplier: 0.6,
  endSilenceMs: 1400,
  shortTurnEndSilenceMs: 1800,
};

export type TurnDetectorDiagnostics = {
  mode: DetectorMode;
  noiseFloor: number;
  speechThreshold: number;
  minSpeechRms: number;
  noiseFloorMultiplier: number;
  longestLoudMs: number; // longest run above the threshold while listening
  inTurn: boolean;
};

// ── Fixed 100 ms frames ──
// The detector judges each piece of audio as a whole (its loudness, and
// whether it counts as speech or silence), so it needs short, even pieces.
// The recorder doesn't guarantee that: on iOS SDK 58 builds it hands over
// 0.4–1.1 s at a time, and one long chunk averages a word with the silence
// around it. PcmFramer cuts whatever arrives into 100 ms frames (3,200
// bytes of 16 kHz 16-bit mono). A remainder under one frame is held for the
// next chunk, so no audio is lost and no sample is split.
export const FRAME_MS = 100;
export const FRAME_BYTES = FRAME_MS * BYTES_PER_MS;

export class PcmFramer {
  private carry: Uint8Array = new Uint8Array(0);

  // Frames completed by this chunk (possibly none). The frames are views of
  // a buffer nothing else writes to.
  push(bytes: Uint8Array): Uint8Array[] {
    let buf = bytes;
    if (this.carry.length > 0) {
      buf = new Uint8Array(this.carry.length + bytes.length);
      buf.set(this.carry, 0);
      buf.set(bytes, this.carry.length);
    }
    const frames: Uint8Array[] = [];
    let offset = 0;
    while (buf.length - offset >= FRAME_BYTES) {
      frames.push(buf.subarray(offset, offset + FRAME_BYTES));
      offset += FRAME_BYTES;
    }
    this.carry = buf.slice(offset);
    return frames;
  }

  // Bytes held back for the next chunk.
  get pendingBytes(): number { return this.carry.length; }

  reset(): void { this.carry = new Uint8Array(0); }
}

export class TurnDetector {
  private mode: DetectorMode = 'paused';
  private preroll: Uint8Array[] = [];
  private prerollMs = 0;
  private turn: Uint8Array[] = [];
  private turnMs = 0;
  private speaking = false; // user has started talking in this turn
  private speechMs = 0;     // audio at or above the threshold in this turn
  private softMs = 0;       // current run between the release level and the threshold
  private loudMs = 0;
  private silenceMs = 0;
  private noiseFloor = 0.004;
  private bargeInEnabled: boolean;
  private tuning: SpeechThresholdTuning;
  private longestLoudMs = 0;
  private pauses: number[] = [];
  private longestPauseMs = 0;

  constructor(bargeInEnabled: boolean, tuning: SpeechThresholdTuning = DEFAULT_SPEECH_TUNING) {
    this.bargeInEnabled = bargeInEnabled;
    this.tuning = tuning;
  }

  getMode(): DetectorMode { return this.mode; }

  private speechThreshold(): number {
    return Math.max(this.tuning.minSpeechRms, this.noiseFloor * this.tuning.noiseFloorMultiplier);
  }

  // Below this, a chunk inside a turn counts as silence.
  private releaseThreshold(speechRms: number): number {
    return Math.max(speechRms * this.tuning.releaseMultiplier, this.noiseFloor * RELEASE_NOISE_FLOOR_MULTIPLIER);
  }

  private endSilenceMs(): number {
    return this.speechMs < SHORT_TURN_SPEECH_MS ? this.tuning.shortTurnEndSilenceMs : this.tuning.endSilenceMs;
  }

  // Read-only snapshot for voice-session diagnostics.
  getDiagnostics(): TurnDetectorDiagnostics {
    return {
      mode: this.mode,
      noiseFloor: this.noiseFloor,
      speechThreshold: this.speechThreshold(),
      minSpeechRms: this.tuning.minSpeechRms,
      noiseFloorMultiplier: this.tuning.noiseFloorMultiplier,
      longestLoudMs: this.longestLoudMs,
      inTurn: this.speaking,
    };
  }

  // Every mode change drops buffered audio, so nothing recorded while Iris
  // was playing ends up in the next turn (except an interrupt's pre-roll).
  setMode(mode: DetectorMode): void {
    this.mode = mode;
    this.preroll = [];
    this.prerollMs = 0;
    this.turn = [];
    this.turnMs = 0;
    this.speaking = false;
    this.speechMs = 0;
    this.softMs = 0;
    this.loudMs = 0;
    this.silenceMs = 0;
  }

  push(bytes: Uint8Array): DetectorEvent {
    if (this.mode === 'paused') return null;
    const ms = bytes.length / BYTES_PER_MS;
    const rms = pcm16Rms(bytes);
    const speechRms = this.speechThreshold();

    if (this.mode === 'speaking') {
      this.addPreroll(bytes, ms);
      if (!this.bargeInEnabled) return null;
      const bargeRms = Math.max(MIN_BARGE_IN_RMS, speechRms * BARGE_IN_MULTIPLIER);
      this.loudMs = rms >= bargeRms ? this.loudMs + ms : 0;
      if (this.loudMs < BARGE_IN_MS) return null;
      // Keep the ~0.5s that triggered the interrupt as the start of the turn.
      const kept = this.preroll;
      const keptMs = this.prerollMs;
      const loudMs = this.loudMs;
      this.setMode('listening');
      this.startTurn(kept, keptMs, loudMs);
      return { type: 'bargeIn' };
    }

    // listening
    if (!this.speaking) {
      this.addPreroll(bytes, ms);
      if (rms >= speechRms) {
        this.loudMs += ms;
        this.longestLoudMs = Math.max(this.longestLoudMs, this.loudMs);
        if (this.loudMs >= SPEECH_START_MS) {
          this.startTurn(this.preroll, this.prerollMs, this.loudMs);
          return { type: 'speechStart' };
        }
      } else {
        this.loudMs = 0;
        this.noiseFloor = Math.max(0.001, this.noiseFloor * 0.9 + rms * 0.1);
      }
      return null;
    }

    this.turn.push(bytes);
    this.turnMs += ms;
    if (rms >= speechRms) {
      // Talking.
      this.endPause();
      this.softMs = 0;
      this.speechMs += ms;
    } else if (rms >= this.releaseThreshold(speechRms)) {
      // Soft: a word ending or soft syllable is held as speech (the silence
      // clock is frozen), but a run past SOFT_HOLD_MS is noise and all of it
      // counts as silence.
      const before = this.softMs;
      this.softMs += ms;
      if (before < SOFT_HOLD_MS && this.softMs >= SOFT_HOLD_MS) this.silenceMs += this.softMs;
      else if (before >= SOFT_HOLD_MS) this.silenceMs += ms;
    } else {
      // Quiet. A short soft run just before it was the end of a word.
      if (this.softMs > 0 && this.softMs < SOFT_HOLD_MS) this.endPause();
      this.softMs = 0;
      this.silenceMs += ms;
    }
    const silenceEnds = this.silenceMs >= this.endSilenceMs();
    if (silenceEnds && this.speechMs < MIN_TURN_SPEECH_MS) {
      const speechMs = Math.round(this.speechMs);
      this.setMode('listening');
      return { type: 'turnDropped', speechMs };
    }
    if (silenceEnds || this.turnMs >= MAX_TURN_MS) {
      const endedBy = silenceEnds ? 'silence' : 'maxLength';
      const silenceWaitMs = this.silenceMs;
      const { chunks, trimmedMs } = trimTrailingSilence(this.turn, silenceWaitMs);
      const info: TurnInfo = {
        endedBy,
        turnMs: Math.round(this.turnMs - trimmedMs),
        trimmedMs: Math.round(trimmedMs),
        silenceWaitMs: Math.round(silenceWaitMs),
        pauses: this.pauses,
        longestPauseMs: Math.round(this.longestPauseMs),
      };
      this.setMode('paused');
      return { type: 'turnEnd', chunks, info };
    }
    return null;
  }

  // The speaker carried on: count the quiet run as a mid-turn pause.
  private endPause(): void {
    if (this.silenceMs > 0) this.recordPause(this.silenceMs);
    this.silenceMs = 0;
  }

  private recordPause(ms: number): void {
    const bucket = PAUSE_BUCKET_LIMITS_MS.findIndex((limit) => ms < limit);
    if (bucket !== -1) this.pauses[bucket]++;
    this.longestPauseMs = Math.max(this.longestPauseMs, ms);
  }

  // speechMs: the loud run that started the turn counts as speech.
  private startTurn(chunks: Uint8Array[], ms: number, speechMs: number): void {
    this.turn = [...chunks];
    this.turnMs = ms;
    this.preroll = [];
    this.prerollMs = 0;
    this.speaking = true;
    this.speechMs = speechMs;
    this.softMs = 0;
    this.silenceMs = 0;
    this.loudMs = 0;
    this.pauses = PAUSE_BUCKET_LIMITS_MS.map(() => 0);
    this.longestPauseMs = 0;
  }

  private addPreroll(bytes: Uint8Array, ms: number): void {
    this.preroll.push(bytes);
    this.prerollMs += ms;
    while (this.preroll.length > 1 && this.prerollMs - this.preroll[0].length / BYTES_PER_MS >= PREROLL_MS) {
      this.prerollMs -= this.preroll.shift()!.length / BYTES_PER_MS;
    }
  }
}
