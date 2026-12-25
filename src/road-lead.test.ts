import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../test/support.ts';
import { loadContent } from '../sim/content/content.ts';
import type { Vec2 } from '../sim/math.ts';
import { startQuests } from '../sim/world/quests.ts';
import { stepWorld } from '../sim/world/step.ts';
import { setFlags } from '../sim/world/story.ts';
import type { World } from '../sim/world/types.ts';
import type { RoadLead } from './road-lead.ts';
import { createRoadLead, ROAD_LEAD } from './road-lead.ts';

const DT: number = 0.05;
const SECONDS: number = 5;

function led(dt: number): readonly string[] {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  world.monsters = [];
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1 };
  startQuests(world);
  setFlags(world, { first_moment: 'cleared' });
  for (let tick: number = 0; tick < 3; tick += 1) stepWorld(world, [], DT);
  world.dialogue = null;
  world.player.pos = { x: 32, z: 30 };
  const seen: string[] = [];
  const lead: RoadLead = createRoadLead({
    sees: (): boolean => true,
    strike: (x: number, z: number): void => void seen.push(`strike ${x.toFixed(1)} ${z.toFixed(1)}`),
    flash: (power: number): void => void seen.push(`flash ${power}`),
    trauma: (amount: number): void => void seen.push(`trauma ${amount}`),
    sound: (at: Vec2): void => void seen.push(`sound ${at.x.toFixed(1)} ${at.z.toFixed(1)}`),
  });
  for (let time: number = 0; time < SECONDS; time += DT) lead.update(dt, world);
  return seen;
}

void test('a bolt on the road is drawn, lights the sky, shakes a little and is heard from its spot', (): void => {
  const [strike, flash, trauma, sound] = led(DT);
  assert.ok(strike !== undefined && strike.startsWith('strike '));
  assert.equal(flash, `flash ${ROAD_LEAD.flash}`);
  assert.equal(trauma, `trauma ${ROAD_LEAD.trauma}`);
  assert.equal(sound, strike.replace('strike', 'sound'));
});

void test('nothing strikes while the world stands still', (): void => {
  assert.deepEqual(led(0), []);
});
