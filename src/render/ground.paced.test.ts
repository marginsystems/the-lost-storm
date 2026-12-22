import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { GroundBatches } from './ground.ts';
import { groundBatches, prepareGround } from './ground.ts';
import type { FramePacer } from './paced-work.ts';

const FRAME_MS: number = 16;

interface SlowClock extends FramePacer {
  frames(): number;
}

function slowClock(stepMs: number): SlowClock {
  let now: number = 0;
  let frames: number = 0;
  return {
    frames: (): number => frames,
    now: (): number => {
      now += stepMs;
      return now;
    },
    next(): Promise<void> {
      frames += 1;
      now += FRAME_MS;
      return Promise.resolve();
    },
  };
}

function zoneOf(content: Content, id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  assert.ok(zone !== undefined);
  return zone;
}

async function sameOverFrames(id: string): Promise<void> {
  const content: Content = loadContent();
  const zone: ZoneDef = zoneOf(content, id);
  const whole: GroundBatches = groundBatches(content, { ...zone });
  const clock: SlowClock = slowClock(1);
  await prepareGround(content, zone, clock);
  assert.ok(clock.frames() > 10, id);
  assert.deepEqual(groundBatches(content, zone), whole);
}

void test('rough ground prepared over frames is the same as ground built in one go', (): Promise<void> => sameOverFrames('ledger_hall'));

void test('flat ground prepared over frames is the same as ground built in one go', (): Promise<void> => sameOverFrames('lampbreak_road'));

void test('ground already built is not built again', async (): Promise<void> => {
  const content: Content = loadContent();
  const zone: ZoneDef = zoneOf(content, 'hideout');
  const built: GroundBatches = groundBatches(content, zone);
  const clock: SlowClock = slowClock(1);
  await prepareGround(content, zone, clock);
  assert.equal(clock.frames(), 0);
  assert.equal(groundBatches(content, zone), built);
});
