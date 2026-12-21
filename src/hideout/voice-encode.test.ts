import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceEncoder, VOICE_WIRE } from './voice-encode.ts';
import type { VoiceEncoder } from './voice-encode.ts';

const BLOCK: number = 128;
const RATES: readonly number[] = [8000, 44100, 48000, 96000];

function expanded(code: number): number {
  return ((code >= 128 ? -1 : 1) * (256 ** ((code % 128) / 127) - 1)) / 255;
}

function tone(rate: number, pitch: number, seconds: number): Float32Array {
  return Float32Array.from({ length: rate * seconds }, (_value: unknown, index: number): number => 0.5 * Math.sin((2 * Math.PI * pitch * index) / rate));
}

function encoded(rate: number, input: Float32Array): Uint8Array[] {
  const packets: Uint8Array[] = [];
  const encoder: VoiceEncoder = createVoiceEncoder(rate, (packet: Uint8Array): void => {
    packets.push(packet.slice());
  });
  for (let at: number = 0; at < input.length; at += BLOCK) encoder.push(input.subarray(at, at + BLOCK));
  return packets;
}

function loudness(packets: readonly Uint8Array[], pitch: number): number {
  const samples: number[] = packets.slice(1).flatMap((packet: Uint8Array): number[] => Array.from(packet, expanded));
  let real: number = 0;
  let imaginary: number = 0;
  samples.forEach((sample: number, index: number): void => {
    const turn: number = (2 * Math.PI * pitch * index) / VOICE_WIRE.rate;
    real += sample * Math.cos(turn);
    imaginary += sample * Math.sin(turn);
  });
  return (2 * Math.hypot(real, imaginary)) / samples.length;
}

for (const rate of RATES) {
  void test(`a microphone at ${rate} Hz goes out as 16 kHz packets of 40 ms with the same pitch and level`, (): void => {
    const packets: Uint8Array[] = encoded(rate, tone(rate, 1000, 2));
    assert.ok(packets.length === 49 || packets.length === 50, `${packets.length} packets in two seconds`);
    assert.ok(packets.every((packet: Uint8Array): boolean => packet.length === 640));
    assert.ok(Math.abs(loudness(packets, 1000) - 0.5) < 0.02, `${loudness(packets, 1000)}`);
  });
}

void test('a pitch 16 kHz cannot carry is filtered out instead of folding into the voice', (): void => {
  assert.ok(loudness(encoded(48000, tone(48000, 12000, 1)), 4000) < 0.01);
  assert.ok(loudness(encoded(44100, tone(44100, 12000, 1)), 4000) < 0.01);
});

void test('a microphone already at 16 kHz is packed sample for sample', (): void => {
  const input: Float32Array = tone(VOICE_WIRE.rate, 440, 1);
  const packets: Uint8Array[] = encoded(VOICE_WIRE.rate, input);
  assert.equal(packets.length, 25);
  assert.ok(Math.abs(expanded(packets[3]?.[100] ?? 0) - (input[3 * 640 + 100] ?? 0)) < 0.02);
});
