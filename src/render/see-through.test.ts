import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { asSeeThrough, markSeeThrough, opaqueSwitchables } from './see-through.ts';

void test('a mesh offers each of its marked opaque materials once', (): void => {
  const marked: MeshStandardMaterial = new MeshStandardMaterial();
  const clear: MeshStandardMaterial = new MeshStandardMaterial({ transparent: true });
  const plain: MeshStandardMaterial = new MeshStandardMaterial();
  markSeeThrough(marked);
  markSeeThrough(clear);
  const mesh: Mesh = new Mesh(undefined, [marked, clear, plain, marked]);
  assert.deepEqual(opaqueSwitchables(mesh), [marked]);
  assert.deepEqual(opaqueSwitchables(new Group()), []);
});

void test('a marked material fades with one shader, not with one for its back and one for its front', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ side: DoubleSide });
  assert.equal(material.forceSinglePass, false);
  markSeeThrough(material);
  assert.equal(material.forceSinglePass, true);
  assert.equal(material.clone().forceSinglePass, true);
});

void test('work done see-through finds the materials see-through and leaves them opaque', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const before: number = material.version;
  const seen: boolean = asSeeThrough([material], (): boolean => material.transparent);
  assert.equal(seen, true);
  assert.equal(material.transparent, false);
  assert.ok(material.version > before);
});

void test('materials are opaque again when the see-through work throws', (): void => {
  const material: Material = new MeshStandardMaterial();
  assert.throws((): void =>
    asSeeThrough([material], (): void => {
      throw new Error('compile failed');
    }),
  );
  assert.equal(material.transparent, false);
});
