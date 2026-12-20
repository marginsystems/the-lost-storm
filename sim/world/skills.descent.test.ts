import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { monsterAttackRate, startSkill } from './skills.ts';

void test('deep monsters and Swift packs recover sooner without shortening their attack warning', (): void => {
  const world = arena(12);
  for (const swift of [false, true]) {
    world.runTrial = null;
    const foe = place(world, 'ossuary_brute', { x: 18, z: 14 }, swift ? ['swift'] : []);
    assert.equal(monsterAttackRate(world, foe), 1);
    world.runTrial = { zone: world.zone.id, depth: 32, progress: 1, goal: 1, wardenId: foe.id, wardenName: foe.def.name, cleared: false };
    const rate = monsterAttackRate(world, foe);
    assert.equal(rate, swift ? 2.5 : 1.992);
    const skill = must(world.content.skills.get(foe.def.skill), 'strike');
    startSkill(world, foe, skill, { x: Math.sin(foe.facing), z: Math.cos(foe.facing) });
    const action = must(foe.action, 'attack');
    assert.equal(action.windup, skill.windup);
    assert.equal(action.recovery, skill.recovery / rate);
    assert.equal(foe.cooldowns[skill.id], skill.cooldown / rate);
  }
});
