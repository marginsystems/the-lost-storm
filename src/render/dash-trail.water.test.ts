import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene, type Vector4 } from 'three';
import { shapeArena } from '../../test/shape-support.ts';
import { stepWorld } from '../../sim/world/step.ts';
import { clearRainSteps, RAIN_STEPS, WAKE } from './rain-steps.ts';
import type { Mote } from './hit-matter.ts';
import { createDashTrails } from './dash-trail.ts';

void test('rolling through a flooded lane leaves several wakes along the travel line', (): void => {
  const lane = shapeArena(['dodge_roll']);
  const world = { ...lane, zone: { ...lane.zone, kind: 'wild' as const, terrain: null, weather: { ...lane.zone.weather, wet: 0.85 }, floors: { '.': 'sluice_water' } } };
  const puffs: Mote[] = [];
  const trails = createDashTrails(new Scene(), {
    burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {},
  }, (_x: number, _z: number, motes: readonly Mote[]): void => void puffs.push(...motes), (): number => 0.5);
  const { pos, id } = world.player;
  const from = { ...pos };
  const aim = { x: from.x + 8, z: from.z };
  clearRainSteps();
  trails.start(id, from, { x: 1, z: 0 }, new Color(), new Color(), null);
  for (let i: number = 0; i < 32; i += 1) {
    stepWorld(world, i === 0 ? [{ type: 'skill', slot: 0, aim, targetId: null }] : [], 1 / 60);
    trails.update(1 / 60, world);
  }
  const wakes = RAIN_STEPS.filter((step: Vector4): boolean => step.w === WAKE.heavy);
  assert.ok(wakes.length >= 3);
  assert.ok(wakes.every((step: Vector4): boolean => step.x > from.x && step.x < pos.x && step.y === from.z));
  assert.ok(puffs.some((puff: Mote): boolean => puff.kind === 'streak'));
  clearRainSteps();
  trails.clear();
});
