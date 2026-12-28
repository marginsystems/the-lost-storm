import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { lampFrustum, lampScore, setLampCamera } from './zone-light-slots.ts';

void test('a nearby visible lamp outranks a distant doorway until the camera turns to it', (): void => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  const lamp = new Vector3(-4, 0, 0);
  const doorway = new Vector3(20, 0, 0);
  assert.equal(lampScore(lampFrustum(scene), doorway, 45, 0, 0), -25);
  setLampCamera(scene, camera);
  const first = lampFrustum(scene);
  assert.equal(lampScore(first, lamp, 15, 0, 0), -11);
  assert.ok(lampScore(first, doorway, 45, 0, 0) > lampScore(first, lamp, 15, 0, 0));
  camera.lookAt(doorway);
  camera.updateMatrixWorld();
  const next = lampFrustum(scene);
  assert.equal(lampScore(next, doorway, 45, 0, 0), -25);
  assert.equal(lampFrustum(new Scene()), null);
});

void test('crossing the view edge changes the lamp score continuously', (): void => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(90, 1, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  setLampCamera(scene, camera);
  const view = lampFrustum(scene);
  const score = (x: number): number => lampScore(view, new Vector3(x, 0, 0), 22, 0, 0);
  assert.ok(score(10.001) > score(9.999));
  assert.ok(score(10.001) - score(9.999) < 0.01);
  assert.ok(score(13) - score(10) > 3);
});
