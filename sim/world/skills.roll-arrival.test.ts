import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { startSkill, stepAction } from './skills.ts';

void test('roll powers use the actual Shadow Step landing, including a blocked blink', (): void => {
  for (const [boots, spell] of [['mist_treader_boots', 'downdraught'], ['forkstep_boots', 'forkline']] as const) {
    for (const blocked of [false, true]) {
      const world = shapeArena(['dodge_roll']);
      const hero = world.player;
      hero.equipped.feet = must(generateItem(world.content, createRng(7), 900, 20, boots, null), 'boots');
      const step = { ...shapeSkill('dodge_roll_slip'), id: 'dodge_roll' };
      const start = { ...hero.pos };
      faceAt(hero, offset(4, 0));
      startSkill(world, hero, step, { x: 4, z: 0 });
      const action = must(hero.action, 'step');
      if (blocked) action.target = { x: -1, z: -1 };
      stepAction(world, hero, step.windup);
      assert.deepEqual(hero.pos, blocked ? start : offset(4, 0));
      const cast = must(world.echoes.find((echo): boolean => echo.skill.form === spell), boots);
      assert.deepEqual(cast.origin, hero.pos);
      assert.deepEqual(cast.target, hero.pos);
    }
  }
});
