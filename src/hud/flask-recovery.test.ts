import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Content } from '../../sim/content/types.ts';
import { loadContent } from '../../sim/content/content.ts';
import { createFlasks, stepFlasks, useFlask } from '../../sim/world/flasks.ts';
import type { FlaskState, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { recoveryLevel } from './flask-recovery.ts';

const content: Content = loadContent();

void test('a globe shows only its own remaining doses, including two drinks in flight', (): void => {
  const flasks: FlaskState[] = createFlasks(content, null);
  const life = must(flasks[0], 'life');
  const mana = must(flasks[1], 'mana');
  assert.equal(recoveryLevel(flasks, 'life', 40, 100), 0);
  life.doses.push({ rate: 10, timeLeft: 1.5 }, { rate: 20, timeLeft: 0.5 });
  mana.doses.push({ rate: 4, timeLeft: 2 });
  assert.equal(recoveryLevel(flasks, 'life', 40, 100), 0.65);
  assert.equal(recoveryLevel(flasks, 'mana', 0, 20), 0.4);
  assert.equal(recoveryLevel(flasks, 'life', 90, 100), 1);
  assert.equal(recoveryLevel(flasks, 'life', 100, 100), 0);
  assert.equal(recoveryLevel(flasks, 'mana', 0, 0), 0);
});

void test('the line stays put as liquid fills, falls with a hit and vanishes when the drink runs out', (): void => {
  const world: World = worldIn(content, content.world.start, 3);
  const hero = world.player;
  hero.maxLife = 400;
  hero.life = 100;
  useFlask(world, hero, 0);
  const level = (): number => recoveryLevel(hero.flasks, 'life', hero.life, hero.maxLife);
  assert.equal(level(), 0.6);
  stepFlasks(world, hero, 1);
  assert.ok(Math.abs(level() - 0.6) < 1e-6);
  hero.life -= 40;
  assert.ok(Math.abs(level() - 0.5) < 1e-6);
  stepFlasks(world, hero, 2);
  assert.equal(level(), 0);
  assert.ok(Math.abs(hero.life - 200) < 1e-6);
});
