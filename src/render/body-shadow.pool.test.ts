import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Group, Mesh } from 'three';
import { createBodyShadow, leanBodyShadows } from './body-shadow.ts';
import { createContactShadowPool } from './contact-shadow.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';

beforeEach((): void => leanBodyShadows(null));
afterEach((): void => leanBodyShadows(null));

void test('pooled body shadows use the instanced pool at full opacity and switch to a fading unreflected mesh while fading', (): void => {
  const scene: Group = new Group();
  const pool = createContactShadowPool(scene, 4);
  const root: Group = new Group();
  root.position.set(3, 0, -2);
  scene.add(root);
  const shadow = createBodyShadow(root, pool);

  shadow.follow(scene, 0, 1.2);
  assert.equal(pool.active, 1);
  assert.equal(scene.children.length, 2);

  shadow.shade(0.5);
  assert.equal(pool.active, 0);
  assert.equal(scene.children.length, 3);
  const fadeMesh = scene.children.find((child): child is Mesh => child instanceof Mesh && child !== pool.mesh);
  assert.ok(fadeMesh !== undefined);
  assert.equal(fadeMesh.visible, true);
  assert.equal(fadeMesh.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);

  shadow.shade(1);
  assert.equal(pool.active, 1);
  assert.equal(fadeMesh.parent, null);

  shadow.detach();
  assert.equal(pool.active, 0);
  shadow.follow(scene, 0, 1.2);
  assert.equal(pool.active, 1);

  shadow.dispose();
  assert.equal(pool.active, 0);
  pool.dispose();
});
