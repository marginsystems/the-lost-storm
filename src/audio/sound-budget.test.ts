import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Decoding, SoundBudget, SoundDecoder } from './sound-budget.ts';
import { createSoundDecoder, decodeRate, foldsToOne, SOUND_BUDGETS } from './sound-budget.ts';

const PLAYED: number = 48_000;
const PHONE: SoundBudget = SOUND_BUDGETS.mobile;
const DESKTOP: SoundBudget = SOUND_BUDGETS.desktop;
const BYTES_PER_SAMPLE: number = 4;

interface Studio {
  readonly decoder: SoundDecoder;
  readonly rates: number[];
  readonly folded: number[];
}

function clip(seconds: number, channels: number, sampleRate: number): AudioBuffer {
  const length: number = Math.round(seconds * sampleRate);
  return { duration: seconds, length, numberOfChannels: channels, sampleRate, copyFromChannel: (): void => undefined, copyToChannel: (): void => undefined, getChannelData: (): Float32Array<ArrayBuffer> => new Float32Array(0) };
}

function bytesOf(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * BYTES_PER_SAMPLE;
}

type Offline = 'works' | 'missing' | 'cannot decode';

function studio(budget: SoundBudget, seconds: number, offline: Offline = 'works'): Studio {
  const rates: number[] = [];
  const folded: number[] = [];
  const at = (sampleRate: number): Decoding => ({
    sampleRate,
    decodeAudioData: (bytes: ArrayBuffer): Promise<AudioBuffer> => {
      const whole: number = bytes.byteLength;
      structuredClone(bytes, { transfer: [bytes] });
      if (whole === 0) return Promise.reject(new Error('the bytes were already used'));
      if (offline === 'cannot decode' && sampleRate !== PLAYED) return Promise.reject(new Error('cannot decode at this rate'));
      rates.push(sampleRate);
      return Promise.resolve(clip(seconds, 2, sampleRate));
    },
  });
  const decoder: SoundDecoder = createSoundDecoder({
    budget,
    playing: at(PLAYED),
    atRate: (rate: number): Decoding => {
      if (offline === 'missing') throw new Error('not supported');
      return at(rate);
    },
    fold: (buffer: AudioBuffer): Promise<AudioBuffer> => {
      if (offline !== 'works') return Promise.reject(new Error('not supported'));
      folded.push(buffer.sampleRate);
      return Promise.resolve(clip(buffer.duration, 1, buffer.sampleRate));
    },
  });
  return { decoder, rates, folded };
}

void test('a desktop decodes every sound at the rate it plays, as it always did', async (): Promise<void> => {
  const desk: Studio = studio(DESKTOP, 144);
  const loop: AudioBuffer = await desk.decoder(new ArrayBuffer(1), 'loop');
  await desk.decoder(new ArrayBuffer(1), 'effect');
  assert.deepEqual(desk.rates, [PLAYED, PLAYED]);
  assert.equal(loop.numberOfChannels, 2);
  assert.deepEqual(desk.folded, []);
});

void test('a phone holds a long ambience loop in under a quarter of the memory', async (): Promise<void> => {
  const phone: Studio = studio(PHONE, 144);
  const loop: AudioBuffer = await phone.decoder(new ArrayBuffer(1), 'loop');
  assert.equal(loop.numberOfChannels, 1);
  assert.equal(loop.duration, 144);
  assert.ok(bytesOf(loop) < bytesOf(clip(144, 2, PLAYED)) / 4);
});

void test('a phone keeps a short loop in stereo and gives effects a higher rate than loops', async (): Promise<void> => {
  const phone: Studio = studio(PHONE, 28);
  assert.equal((await phone.decoder(new ArrayBuffer(1), 'loop')).numberOfChannels, 2);
  await phone.decoder(new ArrayBuffer(1), 'effect');
  assert.deepEqual(phone.rates, [PHONE.loopRate, PHONE.effectRate]);
  assert.ok((PHONE.effectRate ?? 0) > (PHONE.loopRate ?? Infinity));
  assert.equal(foldsToOne(PHONE, 'effect', clip(600, 2, PLAYED)), false);
});

async function playsAtFullRate(offline: Offline): Promise<void> {
  const phone: Studio = studio(PHONE, 144, offline);
  const loop: AudioBuffer = await phone.decoder(new ArrayBuffer(8), 'loop');
  assert.deepEqual(phone.rates, [PLAYED], offline);
  assert.equal(loop.numberOfChannels, 2);
}

void test('a browser without low-rate decoding, or one that fails at it, still plays every sound', async (): Promise<void> => {
  await Promise.all([playsAtFullRate('missing'), playsAtFullRate('cannot decode')]);
});

void test('a rate is only ever lowered, never raised above what the device plays', (): void => {
  assert.equal(decodeRate(PHONE, 'loop', 16_000), null);
  assert.equal(decodeRate(PHONE, 'effect', PLAYED), PHONE.effectRate);
  assert.equal(decodeRate(DESKTOP, 'loop', PLAYED), null);
  assert.ok(PHONE.cacheBytes < DESKTOP.cacheBytes);
});
