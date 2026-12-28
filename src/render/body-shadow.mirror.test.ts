import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Layers, Mesh, type Object3D } from 'three';
import { createBodyShadow } from './body-shadow.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';

void test('the mirror sees a visitor while only the main camera sees the contact shadow', (): void => {
  const world: Group = new Group();
  const visitor: Group = new Group();
  world.add(visitor);
  const body = createBodyShadow(visitor);
  body.follow(world, 0, 1);
  const shadow = world.children.find((child: Object3D): child is Mesh => child instanceof Mesh);
  assert.ok(shadow);
  const camera: Layers = new Layers();
  camera.enable(RAIN_MIRROR.unreflectedLayer);
  assert.ok(camera.test(shadow.layers));
  body.shade(0.5);
  assert.ok(camera.test(shadow.layers));
  camera.disable(RAIN_MIRROR.unreflectedLayer);
  assert.ok(camera.test(visitor.layers));
  assert.equal(camera.test(shadow.layers), false);
});
