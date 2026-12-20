import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { kill } from '../../sim/world/combat.ts';
import { setOut } from '../../sim/world/run-table.ts';
import type { World } from '../../sim/world/types.ts';
import { descentBarModel, descentClearSubtitle, descentClock, descentResult, descentWardenSubtitle } from './descent-status.ts';

const content: Content = loadContent();

void test('descent bar hides outside a run, fills during the Storm Trial, and switches to live Warden life', (): void => {
  const world: World = worldIn(content, content.world.town, 8);
  world.player.level = 60;
  world.player.waypoints.push('under_hall');
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  assert.equal(descentBarModel(world).shown, false);

  setOut(world, { zone: 'under_hall', depth: 1, pins: [] });
  assert.equal(descentClock(world), '8:00 left · On pace for Depth VI');
  world.run.elapsed = 120;
  assert.equal(descentClock(world), '6:00 left · On pace for Depth IV');
  assert.equal(descentResult(120), 'DESCENT CLEARED · 2:00');
  world.run.elapsed = 480;
  assert.match(descentClock(world), /Overtime/);
  assert.match(descentResult(480), /NO ADVANCE/);
  const initial = descentBarModel(world);
  assert.equal(initial.shown, true);
  assert.equal(initial.warden, false);
  assert.equal(initial.heading, 'Depth I · Level 60');
  assert.equal(initial.sub, 'Storm Trial · 0%');

  const initialMonsters = world.monsters.slice();
  for (const monster of initialMonsters) {
    if (world.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(world, monster, { x: 1, z: 0 });
  }
  const warden = must(world.monsters.find((monster): boolean => monster.id === world.runTrial?.wardenId), 'warden');
  warden.life = warden.maxLife * 0.5;
  const active = descentBarModel(world);
  assert.equal(active.shown, true);
  assert.equal(active.warden, true);
  assert.equal(active.sub, 'Depth Warden');
  warden.aggro = false;
  assert.match(descentBarModel(world).sub, /^Depth Warden · /);
  assert.ok(Math.abs(active.fraction - 0.5) < 0.01);

  assert.match(descentWardenSubtitle(world, 2, 'Ashen Keeper'), /Ashen Keeper · Depth II · Level 62/);
  assert.equal(descentClearSubtitle(world, 1, 2, 2), 'Depth II unlocked (Level 62) · +2 Storm Marks');
  assert.equal(descentClearSubtitle(world, 2, null, 1), 'Depth II · Level 62 · +1 Storm Mark');
});
