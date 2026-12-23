import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { newLooks, programLook } from './program-look.ts';

function box(packed: boolean): Mesh {
  const geometry: BoxGeometry = new BoxGeometry(1, 1, 1);
  if (packed) geometry.setAttribute('normal', new BufferAttribute(new Int8Array(geometry.getAttribute('normal').count * 3), 3, true));
  return new Mesh(geometry, new MeshStandardMaterial());
}

void test('models that share a program but keep their shape data differently are both kept, as the graphics card prepares each kind of data on its own', (): void => {
  const [loose, same, packed]: readonly [Mesh, Mesh, Mesh] = [box(false), box(false), box(true)];
  assert.equal(programLook(loose), programLook(packed));
  assert.deepEqual(newLooks([loose, same, packed]), [loose, packed]);
});
