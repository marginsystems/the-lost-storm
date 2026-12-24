import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { floorOf, powerName } from '../../sim/world/descent-path.ts';
import type { Floor, Fork } from '../../sim/world/descent-path.ts';
import { setOut } from '../../sim/world/run-table.ts';
import { stepDescent } from '../../sim/world/run-trial.ts';
import type { World } from '../../sim/world/types.ts';
import { descentBarModel } from './descent-status.ts';

const content: Content = loadContent();
const PAY: Readonly<Record<string, string>> = { brutal: '+2 items', unyielding: '+1 item', swift: '+100% gold', smouldering: '+80% gold' };

function trip(): { readonly world: World; readonly floor: Floor } {
  const world: World = worldIn(content, content.world.town, 8);
  world.player.level = 80;
  world.player.waypoints.push('under_hall');
  world.run.bestDepth = 8;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: 'under_hall', depth: 8, pins: [], route: { seed: 0, choices: [] } });
  return { world, floor: must(floorOf(world.zone), 'floor') };
}

function payOf(fork: Fork): string {
  return must(PAY[fork.power], fork.power);
}

void test('the line at a fork names the power of the red banner and what it pays', (): void => {
  const { world, floor } = trip();
  const fork: Fork = must(floor.forks[0], 'fork');
  world.player.pos = { x: floor.middle, z: fork.cut + 2 };
  const offer: string = `${powerName(fork.power)}, ${payOf(fork).replace(/(items?)$/, '$1 per leader')}`;
  assert.equal(descentBarModel(world).sub, fork.redLeft ? `← ${offer} · Safe →` : `← Safe · ${offer} →`);
  assert.equal(descentBarModel(world).heading, 'Depth VIII · 0% cleared');
});

void test('the header shows the pay the run now has, and a blue banner leaves it empty', (): void => {
  for (const red of [true, false]) {
    const { world, floor } = trip();
    const fork: Fork = must(floor.forks[0], 'fork');
    world.player.pos = { x: red === fork.redLeft ? fork.left : fork.right, z: fork.cut };
    stepDescent(world);
    assert.equal(descentBarModel(world).heading, red ? `Depth VIII · 0% · ${payOf(fork)}` : 'Depth VIII · 0% cleared');
  }
});
