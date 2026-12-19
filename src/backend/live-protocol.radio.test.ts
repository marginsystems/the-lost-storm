import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readServerFrame } from './live-protocol.ts';

void test('radio frames have a bounded waveform and only known audiences', (): void => {
  const frame = { type: 'radio', channel: 'nearby', name: 'Wren', audio: btoa('a'.repeat(640)) };
  assert.deepEqual(readServerFrame(JSON.stringify(frame)), frame);
  assert.equal(readServerFrame(JSON.stringify({ ...frame, channel: 'general' })), null);
  assert.equal(readServerFrame(JSON.stringify({ ...frame, audio: 'noise' })), null);
  const caption = { type: 'caption', channel: 'party', name: 'Wren', text: '你好' };
  assert.deepEqual(readServerFrame(JSON.stringify(caption)), caption);
  assert.equal(readServerFrame(JSON.stringify({ ...caption, text: 'x'.repeat(241) })), null);
});
