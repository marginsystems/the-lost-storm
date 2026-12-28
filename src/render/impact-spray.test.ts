import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { arena, ARENA_CENTRE } from '../../test/arena-support.ts';
import { createHitBurst, heightInAir, HIT_BURST, landsAfter } from './hit-burst.ts';
import type { Mote } from './hit-matter.ts';
import { landingSpray, rollDrops } from './impact-spray.ts';
import { clearRainSteps, RAIN_STEPS, WAKE } from './rain-steps.ts';

const AHEAD = { x: 0, z: 1 } as const;
const FLASH: number = 0xffb87a;

function flood(wet: number): ZoneDef {
  const { zone } = arena(1);
  return { ...zone, kind: 'wild', terrain: null, floors: { '.': 'sluice_water' }, weather: { ...zone.weather, wet } };
}

function landing(wet: number, density: number): Mote[] {
  return landingSpray(flood(wet), ARENA_CENTRE, AHEAD, FLASH, 2, density, (): number => 0.48);
}

void test('a heavy landing parts the water on both sides, scales down with the particle budget and never splashes on a dry floor', (): void => {
  clearRainSteps();
  assert.equal(landing(0, 1).length, 0);
  assert.ok(RAIN_STEPS.every(({ w }): boolean => w === 0));
  const full: Mote[] = landing(0.8, 1);
  const wakes = RAIN_STEPS.filter(({ w }): boolean => w === WAKE.impact);
  assert.equal(wakes.length, 2);
  assert.ok(full.some(({ kind }): boolean => kind === 'puff'));
  assert.ok(full.every(({ x, vx }): boolean => (x - ARENA_CENTRE.x) * vx > 0));
  assert.ok(full.length < HIT_BURST.capacity / 6);
  const half: Mote[] = landing(0.8, 0.5);
  assert.ok(half.length > 0 && half.length <= full.length / 2);
  clearRainSteps();
});

void test('droplets crest and fall in the same instanced draw, retiring at first contact instead of bouncing like gravel', (): void => {
  const drops: Mote[] = landing(0.8, 1).filter((mote: Mote): boolean => mote.water === true);
  assert.ok(drops.length > 0);
  const hits = createHitBurst(new Group());
  hits.scatter(ARENA_CENTRE.x, ARENA_CENTRE.z, drops);
  const look = hits.mesh.geometry.getAttribute('iLook');
  for (const [index, drop] of drops.entries()) {
    const flight: number = landsAfter(drop);
    assert.ok(flight > 0 && flight < drop.life);
    assert.ok(heightInAir(drop, flight / 2) > drop.y);
    assert.ok(Math.abs(flight - look.getY(index)) < 1e-5);
  }
  hits.update(1);
  assert.equal(hits.mesh.visible, false);
  clearRainSteps();
});

void test('a roll fans droplets behind both shoulders and picks up both sky and warm reflections', (): void => {
  const jet = { x: 3, z: 7, dirX: -1, dirZ: 0 };
  const count: number = 15;
  const warm: Mote[] = rollDrops(jet, count, (): number => 0.1);
  const cool: Mote[] = rollDrops(jet, count, (): number => 0.9);
  assert.equal(warm.length, count);
  assert.ok(warm.every(({ vx, vy }): boolean => vx < 0 && vy > 0));
  assert.ok(warm.some(({ vz }): boolean => vz < 0) && warm.some(({ vz }): boolean => vz > 0));
  assert.ok(warm.every(({ color }): boolean => (color >> 16) > (color & 255)));
  assert.ok(cool.every(({ color }): boolean => (color >> 16) < (color & 255)));
});
