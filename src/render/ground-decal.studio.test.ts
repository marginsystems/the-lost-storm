import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, Scene, ShaderMaterial } from 'three';
import { awaitsDecalDraw, groundDecalBox, groundDecalsIn, layOnGround, liftOffGround, useStudioFloor } from './ground-decal.ts';

void test('an orthographic preview owns its decals and leaves the gameplay depth pass alone', (): void => {
  const studio: Scene = new Scene();
  const world: Scene = new Scene();
  const sample: Mesh = new Mesh(groundDecalBox(0.5), new ShaderMaterial());
  const live: Mesh = new Mesh(groundDecalBox(0.5), new ShaderMaterial());
  studio.add(sample);
  world.add(live);
  layOnGround(sample);
  layOnGround(live);
  useStudioFloor(studio);
  assert.deepEqual(groundDecalsIn(studio), []);
  assert.equal(groundDecalsIn(world)[0], live);
  assert.equal(sample.layers.isEnabled(0), true);
  assert.equal(live.layers.isEnabled(0), false);
  assert.equal(awaitsDecalDraw(sample), false);
  liftOffGround(live);
});
