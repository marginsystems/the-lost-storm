import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import type { RigCloth } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import { readAsWhole } from '../three-kit/real-numbers.ts';
import { hangPanels } from './cloth-panels.ts';
import { dressPiece } from './dress-piece.ts';
import { mageCharm } from './mage-charm.ts';
import { casterGeometry } from './shadow-caster.ts';
import { fitToSkeleton } from './wearables.ts';

const SKIRT: RigCloth = {
  panels: [{ bone: 'pelvis', from: [-0.2, 0.7, 0], to: [0.2, 1, 0.2], rows: 2 }],
  hang: { stiffness: 3, tipStiffness: 1, damping: 1, drag: 1, gravity: 1, wind: 0, radius: 0.02, maxAngleDegrees: 120 },
  colliders: [],
};

function bone(name: string): Bone {
  const made: Bone = new Bone();
  made.name = name;
  return made;
}

function worn(material: MeshStandardMaterial = new MeshStandardMaterial()): SkinnedMesh {
  const geometry: BufferGeometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array([0, 0.987, 0.085, 0.1, 0.9, 0.085, 0, 0.8, 0.085]), 3))
    .setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3))
    .setAttribute('skinIndex', new BufferAttribute(new Float32Array(12), 4))
    .setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geometry.setIndex([0, 1, 2]);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, material);
  mesh.bind(new Skeleton([bone('pelvis')]));
  return mesh;
}

function whole(geometry: BufferGeometry): readonly string[] {
  return Object.entries(geometry.attributes).flatMap(([name, attribute]): string[] => (readAsWhole(attribute) ? [name] : []));
}

void test('joints the game writes for clothes, shadows, hanging cloth and jewelry are floats, and the panel mark is a share', (): void => {
  const piece: SkinnedMesh = worn();
  assert.deepEqual(whole(fitToSkeleton(piece, new Skeleton([bone('root'), bone('pelvis')]), 'coat')), []);
  assert.deepEqual(whole(casterGeometry([{ geometry: piece.geometry, bindMatrix: new Matrix4(), ranges: null }], new Matrix4())), []);
  assert.deepEqual(whole(dressPiece(piece, (_dress, material) => material, {}, 'Mage_Robe_Trim').geometry), []);

  const skirt: SkinnedMesh = worn();
  const body: Group = new Group();
  body.add(must(skirt.skeleton.bones[0], 'pelvis'), skirt);
  const before: BufferGeometry = skirt.geometry;
  hangPanels(body, SKIRT);
  assert.notEqual(skirt.geometry, before);
  assert.deepEqual(whole(skirt.geometry), []);

  const skin: SkinnedMesh = worn(new MeshStandardMaterial({ name: 'skin' }));
  const gold: MeshStandardMaterial = new MeshStandardMaterial({ name: 'gold' });
  const charm: SkinnedMesh = must(mageCharm([{ region: 'neck', meshes: [], materials: [gold] }, { region: 'chest', meshes: [skin], materials: [] }], (mesh: SkinnedMesh): BufferGeometry => mesh.geometry), 'charm');
  assert.deepEqual(whole(charm.geometry), []);
});
