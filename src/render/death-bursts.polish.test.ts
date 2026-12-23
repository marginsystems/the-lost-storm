import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { createDeathBursts, FALL } from './death-bursts.ts';
import type { BurstOptions } from './particles.ts';

const BONE: Color = new Color(0xe9e2cf);

void test('a burning monster death bursts extra embers, flames and a fire flash light', (): void => {
  const world: World = shapeArena(['fire_burst']);
  const monster: MonsterState = dummy(world, offset(2, 0));
  const skill = world.player.skills[0];
  assert.ok(skill !== undefined && skill !== null);
  const sprays: Color[] = [];
  const rings: Color[] = [];
  const flashes: number[] = [];
  const bursts = createDeathBursts({
    spray(_x: number, _y: number, _z: number, color: Color, _count: number, _overrides: Partial<BurstOptions>): void {
      sprays.push(color);
    },
    ring(_x: number, _z: number, _radius: number, color: Color, _duration: number): void {
      rings.push(color);
    },
    flashLight(_x: number, _y: number, _z: number, _color: Color, intensity: number): void {
      flashes.push(intensity);
    },
    colorOf: (hex: string): Color => new Color(hex),
    trauma: (): void => undefined,
    scatter: (): void => undefined,
    density: (): number => 1,
    bone: BONE,
  });
  const events: WorldEvent[] = [
    { type: 'damage', targetId: monster.id, sourceId: world.player.id, targetTeam: 'monster', amount: 10, crit: false, killed: true, pos: monster.pos, direction: { x: 1, z: 0 }, skill, burn: true, shoveGraced: false },
    { type: 'death', actorId: monster.id, team: 'monster', pos: monster.pos, direction: { x: 1, z: 0 } },
  ];
  bursts.handle(events, world);
  assert.ok(sprays.some((color: Color): boolean => color.getHex() === FALL.emberTint));
  assert.ok(sprays.some((color: Color): boolean => color.getHex() === FALL.flameTint));
  assert.ok(rings.some((color: Color): boolean => color.getHex() === FALL.emberTint));
  assert.ok(flashes.includes(FALL.burnLight));
});
