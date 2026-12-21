import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CENTRE, ARENA_CONTENT } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { Content, SkillDef, SurfaceDef } from '../content/types.ts';
import { stepHeat } from './heat.ts';
import type { PlayerState, World } from './types.ts';

const fire: SkillDef = must(ARENA_CONTENT.skills.get('fire_burst'), 'fire_burst');
const scorch: SkillDef = { ...fire, id: 'test_scorch', burn: { kind: 'fire', duration: 1, tick: 0.25, share: 0.1 } };
const floor: SurfaceDef = must(ARENA_CONTENT.surfaces.get('cave_floor'), 'cave_floor');
const vent: SurfaceDef = { ...floor, id: 'test_vent', heat: { skill: 'test_scorch', lifeShare: 0.4, hurtsMonsters: true } };
const CONTENT: Content = {
  ...ARENA_CONTENT,
  skills: new Map<string, SkillDef>([...ARENA_CONTENT.skills, [scorch.id, scorch]]),
  surfaces: new Map<string, SurfaceDef>([...ARENA_CONTENT.surfaces, [vent.id, vent], [floor.id, floor]]),
};

void test('a party guest standing on hot ground is set alight like the leader', (): void => {
  const world: World = arena(3, CONTENT);
  const tile: string = must(Object.keys(world.zone.floors)[0], 'floor tile');
  world.zone = { ...world.zone, floors: { ...world.zone.floors, [tile]: vent.id } };
  const guest: PlayerState = { ...arena(3, CONTENT).player, id: world.nextId, pos: { x: ARENA_CENTRE.x + 1, z: ARENA_CENTRE.z } };
  world.nextId += 1;
  world.heroes.push(guest);
  stepHeat(world);
  assert.equal(must(guest.burn, 'guest burn').source, scorch.id);
  assert.equal(must(world.player.burn, 'leader burn').source, scorch.id);
});
