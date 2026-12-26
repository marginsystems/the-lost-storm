import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ObjectiveDef } from '../../sim/content/types.ts';
import { xpToNextLevel } from '../../sim/progression.ts';
import { grantXp } from '../../sim/world/character.ts';
import { createWorld } from '../../sim/world/create.ts';
import { forceStrike } from '../../sim/world/moments.ts';
import { stepWorld } from '../../sim/world/step.ts';
import { setFlags } from '../../sim/world/story.ts';
import type { GroundItem, MomentState, World } from '../../sim/world/types.ts';
import { echoesOf, slay, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { firstSteps, levelGoal, thirdLevel } from './first-steps.ts';

const content: Content = loadContent();
const DT: number = 1 / 30;

for (const hero of ['man', 'woman']) {
  void test(`the opening objective names the waiting weapon for ${hero} until pickup`, (): void => {
    const world: World = createWorld(content, { seed: 4, save: null, opening: true, hero });
    const goal: ObjectiveDef = must(content.quests.get('out_of_the_mist')?.objectives[0], 'leave');
    assert.equal(firstSteps(world, goal), null);
    for (let step: number = 0; step < 300 && world.wake !== null; step += 1) stepWorld(world, [], DT);
    setFlags(world, { opening: 'read', first_choice: 'took_journal' });
    assert.equal(world.player.quests['out_of_the_mist'], 0);
    stepWorld(world, [], DT);
    const weapon: GroundItem = must(world.ground[0], 'weapon');
    assert.equal(firstSteps(world, goal), hero === 'man' ? 'Pick up the Rusted Blade' : 'Pick up the Worn Crossbow');
    stepWorld(world, [{ type: 'pickup', groundId: weapon.id }], DT);
    for (let step: number = 0; step < 300 && world.player.equipped.weapon === null; step += 1) stepWorld(world, [], DT);
    assert.ok(world.player.equipped.weapon);
    assert.equal(firstSteps(world, goal), null);
  });
}

void test('the Hall fight earns a point and the optional XP line counts down through level two', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 5);
  standAt(world, { x: 14, z: 30 });
  stepWorld(world, [], DT);
  const goal: ObjectiveDef = must(content.quests.get('to_the_waystation')?.objectives[0], 'shelter');
  assert.equal(levelGoal(world, goal), '');
  const moment: MomentState = must(forceStrike(world, { x: 20, z: 30 }, 'campfire'), 'strike');
  for (let step: number = 0; step < 300 && moment.phase === 'mark'; step += 1) stepWorld(world, [], DT);
  standAt(world, moment.pos);
  stepWorld(world, [], DT);
  stepWorld(world, [], DT);
  slay(world, echoesOf(world, moment));
  for (let step: number = 0; step < 300 && moment.outcome !== 'resolved'; step += 1) stepWorld(world, [], DT);
  assert.equal(world.player.skillPoints, 1);
  assert.equal(world.player.quests['to_the_waystation'], 0);
  const left: number = xpToNextLevel(content.player.xp, 1) - world.player.xp;
  assert.ok(left > 1);
  assert.equal(levelGoal(world, goal), `Fight nearby packs · ${left} XP to level 2`);
  grantXp(world, left - 1);
  assert.equal(levelGoal(world, goal), 'Fight nearby packs · 1 XP to level 2');
  grantXp(world, 1);
  const next: number = xpToNextLevel(content.player.xp, 2);
  assert.equal(levelGoal(world, goal), `${next} XP to level 3 · +2 skill points`);
  grantXp(world, next - 1);
  assert.equal(levelGoal(world, goal), '1 XP to level 3 · +2 skill points');
  assert.equal(thirdLevel(world)?.share, (next - 1) / next);
  world.player.alive = false;
  assert.equal(thirdLevel(world), null);
  world.player.alive = true;
  grantXp(world, 1);
  assert.equal(levelGoal(world, goal), '');
});
