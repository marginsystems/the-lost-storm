import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import { createBodyShadow } from './body-shadow.ts';
import { CONTACT_SHADOW, createContactShadowPool } from './contact-shadow.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';

void test('ten stationary visitors share one shadow draw without uploads or sharing a departing visitor’s fade', (): void => {
  const scene: Group = new Group();
  const pool = createContactShadowPool(scene);
  const visitors = Array.from({ length: 10 }, (_, i: number) => {
    const root: Group = new Group();
    root.position.set(i, 0, -i);
    return createBodyShadow(root, pool);
  });
  for (const shadow of visitors) shadow.follow(scene, 0, 1);
  assert.equal(scene.children.length, 1);
  assert.equal(scene.children[0], pool.mesh);
  assert.equal(pool.mesh.count, 10);
  assert.equal(pool.mesh.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  const version: number = pool.mesh.instanceMatrix.version;
  for (const shadow of visitors) {
    shadow.shade(1);
    shadow.follow(scene, 0, 1);
  }
  assert.equal(pool.mesh.instanceMatrix.version, version);
  const fading = visitors[4];
  assert.ok(fading !== undefined);
  fading.shade(0.5);
  assert.equal(pool.mesh.count, 9);
  const fade = scene.children.find((child): child is Mesh => child instanceof Mesh && child !== pool.mesh);
  assert.ok(fade !== undefined && fade.material instanceof MeshBasicMaterial);
  assert.equal(fade.material.opacity, CONTACT_SHADOW.opacity * 0.5);
  assert.equal(fade.position.x, 4);
  fading.shade(1);
  assert.equal(pool.mesh.count, 10);
  assert.equal(fade.parent, null);
  for (const shadow of visitors) shadow.dispose();
  assert.equal(pool.active, 0);
  pool.dispose();
  assert.equal(scene.children.length, 0);
});
