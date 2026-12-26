import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PropDef, ZoneDef } from '../../sim/content/types.ts';
import { roadZone } from '../../test/road-support.ts';
import { floorUp, liftHere, LIFT_UNIFORMS, useTerrain, withFlatFloor } from './terrain-lift.ts';

const NO_PROPS: ReadonlyMap<string, PropDef> = new Map<string, PropDef>();
const TERRACE: ZoneDef = roadZone({
  id: 'studio_terrace',
  cellSize: 4,
  tiles: ['ww'],
  terrain: { rise: 1, groundStep: 0.6, levels: ['uu'], cliff: 'road_firm', rough: null, blends: [], cliffs: [] },
});
const FLAT: ZoneDef = roadZone({ id: 'studio_flat', cellSize: 4, tiles: ['ww'] });

void test('a skill preview keeps effects at the studio floor and restores the playable terrace even on failure', (): void => {
  useTerrain(TERRACE, NO_PROPS);
  try {
    const texture = LIFT_UNIFORMS.uLiftMap.value;
    assert.ok(texture !== null);
    assert.equal(liftHere(0, 0), 30);
    withFlatFloor((): void => {
      assert.equal(floorUp(0, 0.5, 0), 0.5);
      assert.equal(LIFT_UNIFORMS.uLiftMap.value, texture);
      withFlatFloor((): void => assert.equal(liftHere(0, 0), 0));
      assert.equal(liftHere(0, 0), 0);
    });
    assert.equal(floorUp(0, 0.5, 0), 30.5);
    assert.throws((): void => withFlatFloor((): never => {
      throw new Error('preview interrupted');
    }), /preview interrupted/);
    assert.equal(liftHere(0, 0), 30);
    assert.equal(LIFT_UNIFORMS.uLiftMap.value, texture);
  } finally {
    useTerrain(FLAT, NO_PROPS);
  }
});
