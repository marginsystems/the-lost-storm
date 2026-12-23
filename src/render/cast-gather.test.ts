import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { CastGather } from './cast-gather.ts';
import { CAST_GATHER, createCastGather, gatherScale, gatherStrength } from './cast-gather.ts';

const STORM: Color = new Color('#8fd8ff');
const HEADING: number = 0.7;

void test('the wind-up closes from wide to tight', (): void => {
  assert.equal(gatherScale(0), CAST_GATHER.from);
  assert.equal(gatherScale(1), CAST_GATHER.to);
  assert.ok(gatherScale(0.5) > gatherScale(0.9));
});

void test('its light rises from nothing and is gone when the spell strikes, so nothing swaps in one frame', (): void => {
  assert.equal(gatherStrength(0), 0);
  assert.equal(gatherStrength(0.5), 1);
  assert.equal(gatherStrength(1), 0);
});

void test('it is arms with clear floor between them, never a closed ring', (): void => {
  const { arms, arc } = CAST_GATHER.shape;
  assert.ok(arc < (Math.PI * 2) / arms);
  for (const mesh of createCastGather(STORM, HEADING).meshes) {
    assert.equal(mesh.material.uniforms['uArms']?.value, arms);
    assert.equal(mesh.material.uniforms['uFill']?.value, 0);
  }
});

void test('the arms spin as they close', (): void => {
  const gather: CastGather = createCastGather(STORM, HEADING);
  gather.pose(0.5, 0.24);
  for (const mesh of gather.meshes) {
    assert.equal(mesh.rotation.z, HEADING + CAST_GATHER.turn / 2);
    assert.equal(mesh.material.uniforms['uFront']?.value, gatherScale(0.5) / CAST_GATHER.from);
  }
});
