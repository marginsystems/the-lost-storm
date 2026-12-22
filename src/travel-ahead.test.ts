import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zonePrepared } from '../sim/world/zones.ts';
import { zoneOf } from '../test/support.ts';
import type { FramePacer } from './render/paced-work.ts';
import { TRAVEL_AHEAD, travelAhead } from './travel-ahead.ts';

interface Frames extends FramePacer {
  readonly count: () => number;
  readonly run: (frames: number) => Promise<void>;
}

function frames(): Frames {
  let clock: number = 0;
  let count: number = 0;
  let waiting: (() => void)[] = [];
  const run = async (left: number): Promise<void> => {
    if (left === 0) return;
    const due: readonly (() => void)[] = waiting;
    waiting = [];
    count += due.length;
    for (const next of due) next();
    await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
    await run(left - 1);
  };
  return {
    now: (): number => {
      clock += TRAVEL_AHEAD.frameMs / 40;
      return clock;
    },
    next: (): Promise<void> => new Promise<void>((resolve: () => void): void => void waiting.push(resolve)),
    count: (): number => count,
    run,
  };
}

const content: Content = loadContent();

void test('a place the player is about to travel to gets its walking map over several frames', async (): Promise<void> => {
  const pacer: Frames = frames();
  const zone: ZoneDef = { ...zoneOf(content, 'under_hall') };
  travelAhead(content, pacer)(zone);
  assert.equal(zonePrepared(content, zone), false);
  await pacer.run(200);
  assert.equal(zonePrepared(content, zone), true);
  assert.ok(pacer.count() > 3, `${pacer.count()} frames`);
});

void test('pointing at another place leaves the first one unfinished', async (): Promise<void> => {
  const pacer: Frames = frames();
  const first: ZoneDef = { ...zoneOf(content, 'under_hall') };
  const second: ZoneDef = { ...zoneOf(content, 'lava_depths') };
  const prepare: (zone: ZoneDef) => void = travelAhead(content, pacer);
  prepare(first);
  prepare(second);
  await pacer.run(400);
  assert.equal(zonePrepared(content, first), false);
  assert.equal(zonePrepared(content, second), true);
});
