import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Material, Object3D } from 'three';
import { must } from '../../test/support.ts';
import { dressAttachment } from './character-library.ts';
import type { Dresser } from './character-library.ts';

function firstMaterial(root: Object3D): Material {
  const mesh: Object3D = must(root.children[0], 'attachment mesh');
  assert.ok(mesh instanceof Mesh);
  const material: unknown = mesh.material;
  assert.ok(material instanceof MeshStandardMaterial);
  return material;
}

const dresser: Dresser = (surfaces: Readonly<Record<string, string>>, material: Material): Material => {
  material.name = surfaces[material.name] ?? material.name;
  return material;
};

void test('attachments build their own finish from the same untouched source at either load order', (): void => {
  const metal: MeshStandardMaterial = new MeshStandardMaterial({ name: 'steel' });
  const source: Group = new Group();
  source.add(new Mesh(new BoxGeometry(), metal), new Mesh(new BoxGeometry(), metal));
  for (const finishes of [['forged_axe', 'dark_steel'], ['dark_steel', 'forged_axe']]) {
    for (const finish of finishes) {
      const dressed: Object3D = dressAttachment(source, dresser, { steel: finish });
      assert.equal(firstMaterial(dressed).name, finish);
      assert.equal(dressed.children.length, 1);
      assert.equal(firstMaterial(source), metal);
      assert.equal(metal.name, 'steel');
      assert.equal(source.children.length, 2);
    }
  }
});
