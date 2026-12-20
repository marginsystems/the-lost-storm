import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedMesh, MeshBasicMaterial } from 'three';
import type { Mesh } from 'three';
import { contactShadow, contactShadows } from './contact-shadow.ts';

function look(material: MeshBasicMaterial): readonly unknown[] {
  return [material.color.getHex(), material.alphaMap, material.transparent, material.opacity, material.depthWrite, material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits];
}

void test('instanced contact shadows keep a material of their own, so neither kind changes the other program', (): void => {
  const single: Mesh = contactShadow();
  const many: InstancedMesh = contactShadows(4);
  assert.ok(many instanceof InstancedMesh);
  assert.equal(many.count, 4);
  assert.equal(many.geometry, single.geometry);
  assert.notEqual(many.material, single.material);
  assert.equal(contactShadows(2).material, many.material);
});

void test('instanced contact shadows look exactly like single ones', (): void => {
  const single: Mesh = contactShadow();
  const many: InstancedMesh = contactShadows(1);
  if (!(single.material instanceof MeshBasicMaterial) || !(many.material instanceof MeshBasicMaterial)) throw new Error('contact shadows are basic materials');
  assert.deepEqual(look(many.material), look(single.material));
  assert.equal(many.renderOrder, single.renderOrder);
  assert.equal(many.castShadow, false);
  assert.equal(many.receiveShadow, false);
});
