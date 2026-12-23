import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { Command, World } from '../../sim/world/types.ts';
import { enterZone } from '../../sim/world/zones.ts';
import type { WalkReport } from './body-walk.ts';
import { BODY_WALK, walkBodies } from './body-walk.ts';

const content: Content = loadContent();
const HELD_ASKS: number = 3;

async function walkWith(opensAfter: number): Promise<{ readonly world: World; readonly report: WalkReport; readonly asked: number }> {
  const world: World = createWorld(content, { seed: 7, save: null, opening: true });
  let asked: number = 0;
  const send = (command: Command): void => {
    if (command.type !== 'travel') return;
    const exit = must(world.zone.exits.find((candidate): boolean => candidate.id === command.exit), command.exit);
    if (exit.id === 'east') {
      asked += 1;
      if (asked <= opensAfter) return;
    }
    enterZone(world, must(content.zones.get(exit.to), exit.to), { type: 'start' });
  };
  const report: WalkReport = await walkBodies({ world, scene: new Group(), send, loading: (): boolean => false, sleep: (): Promise<void> => Promise.resolve() });
  return { world, report, asked };
}

void test('the walk asks for an exit again while a scene holds it shut, and goes on once it opens', async (): Promise<void> => {
  const { world, report, asked } = await walkWith(HELD_ASKS);
  assert.equal(asked, HELD_ASKS + 1);
  assert.equal(world.zone.id, 'under_hall');
  assert.equal(report.problems.some((problem: string): boolean => problem.includes('never reached')), false);
});

void test('the walk still gives up on an exit that never opens', async (): Promise<void> => {
  const { world, report, asked } = await walkWith(Number.POSITIVE_INFINITY);
  assert.equal(world.zone.id, 'hall_of_time');
  assert.equal(asked, BODY_WALK.arriveWithinMs / BODY_WALK.askAgainMs);
  assert.ok(report.problems.includes('travel through east never reached hideout'));
});
