import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2 } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import { moveExit } from '../../sim/world/exits.ts';
import type { World } from '../../sim/world/types.ts';
import { createGroundTargets } from '../input-targets.ts';
import type { GroundTargets } from '../input-targets.ts';
import type { LightStand } from './void-light.ts';
import { standingWay, stepLightStand, VOID_LIGHT } from './void-light.ts';
import { onlyExitsMoved, wayComing, wayDark, wayPlace } from './way-light.ts';
import type { WayLight } from './way-light.ts';

const content: Content = loadContent();
const STEP: number = 1 / 60;
const UNSHIFTED = { x: 0, z: 0 } as const;
const NAME_FADES: number = 0.52;

function shore(): World {
  const world: World = createWorld(content, { seed: 1, save: null, opening: true });
  Object.assign(world.player.flags, { opening: 'read', first_choice: 'took_journal', first_blade: 'found' });
  return world;
}

function hall(world: World): ZoneExit {
  return must(world.zone.exits.find((exit: ZoneExit): boolean => exit.id === 'into_the_hall'), 'the way into the Hall');
}

function burn(stand: LightStand, exit: ZoneExit, seconds: number): void {
  for (let step: number = 0; step < seconds / STEP; step += 1) stepLightStand(stand, exit, STEP);
}

void test('the name stays where the light went out, and shows at the new place only once the fire burns there', (): void => {
  const world: World = shore();
  const stand: LightStand = { at: null, strength: 0 };
  assert.equal(standingWay(stand, hall(world), UNSHIFTED).burns, false);
  burn(stand, hall(world), 10);
  const old: ZoneExit = hall(world);
  assert.equal(wayDark(world.zone, old.id, standingWay(stand, old, UNSHIFTED)), false);
  moveExit(world, old.id, { x: old.x + 20, z: old.z });
  const next: ZoneExit = hall(world);
  let hidden: number = 0;
  let there: number = 0;
  for (; hidden < 5; hidden += STEP) {
    const light: WayLight = standingWay(stand, next, UNSHIFTED);
    if (!wayDark(world.zone, next.id, light)) break;
    const place = wayPlace(next, light);
    assert.ok(place.x === old.x || place.x === next.x);
    if (place.x === next.x) {
      if (there === 0) assert.ok(hidden > NAME_FADES, `the name moved after ${hidden.toFixed(2)} s, before it had faded`);
      there += STEP;
    }
    stepLightStand(stand, next, STEP);
  }
  assert.ok(there > 0 && hidden < 1.5, `${hidden.toFixed(2)} s`);
  assert.ok(stand.strength >= VOID_LIGHT.named);
  assert.equal(wayPlace(next, standingWay(stand, next, UNSHIFTED)).x, next.x);
});

void test('ground with no light on it is not a way out, and the same ground is one once the light burns there', (): void => {
  const world: World = shore();
  const exit: ZoneExit = hall(world);
  const stand: LightStand = { at: null, strength: 0 };
  const targets: GroundTargets = createGroundTargets(world, new Vector2(), { placeAt: (): null => null, wayComing: (id: string): boolean => wayComing(id, standingWay(stand, hall(world), UNSHIFTED)) }, (): boolean => false);
  assert.equal(targets.exitAt(exit), null);
  burn(stand, exit, 2);
  assert.equal(targets.exitAt(exit)?.id, exit.id);
  moveExit(world, exit.id, { x: exit.x + 20, z: exit.z });
  assert.equal(targets.exitAt(hall(world)), null);
});

void test('a view that reports no light never blocks the way into the Hall', (): void => {
  const world: World = shore();
  const exit: ZoneExit = hall(world);
  assert.equal(wayComing(exit.id, null), false);
  const targets: GroundTargets = createGroundTargets(world, new Vector2(), { placeAt: (): null => null, wayComing: (id: string): boolean => wayComing(id, null) }, (): boolean => false);
  assert.equal(targets.exitAt(exit)?.id, exit.id);
});

void test('a light keeps its name through a shift of the world, and an exit with no light of its own is never dark', (): void => {
  const world: World = shore();
  const stand: LightStand = { at: null, strength: 0 };
  burn(stand, hall(world), 10);
  moveExit(world, hall(world).id, { x: hall(world).x + 24, z: hall(world).z - 24 });
  const light: WayLight = standingWay(stand, hall(world), { x: 24, z: -24 });
  assert.equal(wayDark(world.zone, light.exit, light), false);
  const plain: ZoneDef = must(content.zones.get('hall_of_time'), 'the Hall');
  for (const exit of plain.exits) assert.equal(wayDark(plain, exit.id, null), false);
});

void test('the names are built again for another zone, but not when a way out only moved', (): void => {
  const world: World = shore();
  const before: ZoneDef = world.zone;
  moveExit(world, hall(world).id, { x: 50, z: 50 });
  assert.equal(onlyExitsMoved(before, world.zone), true);
  assert.equal(onlyExitsMoved(before, must(content.zones.get('hall_of_time'), 'the Hall')), false);
  assert.equal(onlyExitsMoved(before, { ...world.zone, exits: world.zone.exits.slice(1) }), false);
});
