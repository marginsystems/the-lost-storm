import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import { combatSamples } from './combat-samples.ts';
import type { CombatSamples } from './combat-samples.ts';

void test('reports recent command age, gap, jitter and recovery only on a capable server', (): void => {
  const sent: string[] = [];
  const samples: CombatSamples = combatSamples((text: string): void => void sent.push(text));
  const frame: CopyServerFrame = { type: 'copy_frame', frame: { hero: 3, section: {}, self: {}, lists: {}, cells: null }, events: [], ack: 1, dropped: 2 };
  samples.frame(frame, 6000);
  assert.equal(sent.length, 0);
  samples.reconnect(6500);
  samples.frame({ type: 'copy_enter', hero: 3, zone: 'under_hall' }, 7000);
  samples.sent(1, 7020);
  samples.frame({ ...frame, frameSeq: 1 }, 7100, 1500);
  samples.frame({ ...frame, frameSeq: 2 }, 7150);
  samples.correction(0.35);
  samples.frame({ ...frame, frameSeq: 3 }, 12000);
  assert.deepEqual(sent.map((text: string): unknown => JSON.parse(text)), [{ type: 'copy_quality', bytesPerSec: 300, ages: [80], gap: 4850, jitter: 4800, correction: 35, recovery: 600, drops: 2 }]);
});

void test('the report retains the last known drop total when a frame omits it', (): void => {
  const sent: string[] = [];
  const samples: CombatSamples = combatSamples((text: string): void => void sent.push(text));
  const frame: CopyServerFrame = { type: 'copy_frame', frame: { hero: 3, section: {}, self: {}, lists: {}, cells: null }, events: [], ack: null };
  samples.frame({ ...frame, frameSeq: 1, dropped: 3 }, 50);
  samples.frame({ ...frame, frameSeq: 2 }, 5000);
  samples.frame({ ...frame, frameSeq: 3, dropped: 4 }, 10000);
  assert.equal(sent.length, 2);
  assert.match(sent[0] ?? '', /"drops":3}/);
  assert.match(sent[1] ?? '', /"drops":1}/);
});

void test('leaving flushes a bounded partial interval exactly once after a regular report', (): void => {
  const full: string[] = [];
  const samples: CombatSamples = combatSamples((text: string): void => void full.push(text));
  const frame: CopyServerFrame = { type: 'copy_frame', frame: { hero: 3, section: {}, self: {}, lists: {}, cells: null }, events: [], ack: 1, frameSeq: 1, dropped: 2 };
  assert.equal(samples.finish(0), undefined);
  samples.frame(frame, 5000);
  assert.equal(samples.finish(5000), undefined);
  samples.sent(2, 5010);
  samples.frame({ ...frame, frameSeq: 2, ack: 2, dropped: 3 }, 5200, 600);
  samples.correction(4.25);
  assert.deepEqual(samples.finish(5250), { type: 'copy_quality', bytesPerSec: 2400, ages: [190], gap: 200, jitter: 0, correction: 425, recovery: null, drops: 1 });
  assert.equal(samples.finish(5251), undefined);
  assert.equal(full.length, 1);
});
