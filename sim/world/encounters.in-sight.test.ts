import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { distance } from '../math.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import { wakeLength } from './wake.ts';
import type { GroundItem, WakeState, World } from './types.ts';

const content: Content = loadContent();
const DT: number = 1 / 30;
const SIGHT: number = 10;
const FIRST_WEAPONS: Readonly<Record<string, string>> = { man: 'blade', wight_man: 'wight_blade', woman: 'crossbow', wight_woman: 'wight_crossbow' };

function readTheJournal(hero: string): World {
  const world: World = createWorld(content, { seed: 4, save: null, opening: true });
  world.player.hero = hero;
  const wake: WakeState = must(world.wake, 'wake');
  const steps: number = Math.ceil(wakeLength(wake.plan) / DT) + 1;
  for (let step: number = 0; step < steps; step += 1) stepWorld(world, [], DT);
  world.player.flags['first_choice'] = 'took_journal';
  world.player.flags['opening'] = 'read';
  stepWorld(world, [], DT);
  return world;
}

for (const [hero, find] of Object.entries(FIRST_WEAPONS)) {
  void test(`a ${hero} who has read the journal and stands still sees the first weapon waiting on the shore`, (): void => {
    const world: World = readTheJournal(hero);
    assert.notEqual(world.shore, null);
    const weapon: GroundItem = must(
      world.ground.find((ground: GroundItem): boolean => ground.find === find),
      `${find} on the ground`,
    );
    assert.ok(distance(weapon.pos, world.player.pos) <= SIGHT, `${find} lies ${distance(weapon.pos, world.player.pos).toFixed(1)} m away`);
  });
}
