import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import type { DashTrails } from './dash-trail.ts';
import { createDashTrails, DASH_DROPS, DASH_MIST, DASH_TRAIL, dustTone } from './dash-trail.ts';
import type { Mote } from './hit-matter.ts';
import type { ParticleSystem } from './particles.ts';

const TAN: Color = new Color(0x8a7a62);
const SHADOW: Color = new Color(0x5a2fc0);
const SILENT: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

function rolled(wet: boolean): readonly Mote[] {
  const motes: Mote[] = [];
  const trails: DashTrails = createDashTrails(new Scene(), SILENT, (_x: number, _z: number, shown: readonly Mote[]): void => void motes.push(...shown), (): number => 0.5);
  trails.start(1, { x: 0, z: 0 }, { x: 1, z: 0 }, SHADOW, TAN, null, wet);
  trails.land({ x: 5, z: 0 }, { x: 1, z: 0 }, TAN, null, wet);
  trails.clear();
  return motes;
}

void test('a roll on a rain-wet floor throws drops and a thin cool mist, never dry dust', (): void => {
  const wet: readonly Mote[] = rolled(true);
  const drops: readonly Mote[] = wet.filter((mote: Mote): boolean => mote.kind === 'streak');
  const mist: readonly Mote[] = wet.filter((mote: Mote): boolean => mote.kind === 'puff');
  assert.equal(drops.length, 2 * Math.round(DASH_TRAIL.puffCount * DASH_TRAIL.dropShare));
  assert.ok(mist.length > 0 && mist.length < 2 * DASH_TRAIL.puffCount);
  assert.ok(wet.every((mote: Mote): boolean => mote.color !== dustTone(TAN)));
  for (const mote of mist) {
    const tone: Color = new Color(mote.color);
    assert.ok(tone.b > tone.r, 'the mist is cooler than the dust');
  }
  assert.ok(DASH_MIST.cover < DASH_DROPS.cover);
});

void test('a roll on a dry floor keeps its dust and throws no water', (): void => {
  const dry: readonly Mote[] = rolled(false);
  assert.equal(dry.length, 2 * DASH_TRAIL.puffCount);
  assert.ok(dry.every((mote: Mote): boolean => mote.kind === 'puff' && mote.color === dustTone(TAN)));
});
