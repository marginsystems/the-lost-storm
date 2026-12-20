import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import { looksOf } from '../render/program-look.ts';
import { SHADOW_CASTER } from '../render/shadow-caster.ts';
import { createGhost, createGhostStandIn, GHOST, type Ghost, type GhostStandIn } from './ghost.ts';

function body(): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  return geometry;
}

function hero(): Group {
  const root: Group = new Group();
  const bone: Bone = new Bone();
  const skin: SkinnedMesh = new SkinnedMesh(body(), new MeshStandardMaterial());
  skin.add(bone);
  skin.bind(new Skeleton([bone]));
  const shaped: BufferGeometry = body();
  shaped.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(9), 3)];
  const coat: SkinnedMesh = new SkinnedMesh(shaped, new MeshStandardMaterial());
  coat.bind(skin.skeleton);
  const caster: Mesh = new Mesh(body(), new MeshStandardMaterial());
  caster.userData[SHADOW_CASTER.mark] = true;
  root.add(skin, coat, new Mesh(body(), new MeshStandardMaterial()), caster);
  return root;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

function worn(root: Object3D): MeshBasicMaterial[] {
  const found: MeshBasicMaterial[] = [];
  root.traverse((object: Object3D): void => {
    if (isMesh(object) && object.material instanceof MeshBasicMaterial) found.push(object.material);
  });
  return found;
}

void test('the stand-in needs the same shaders as the ghost a glitch shows', (): void => {
  const source: Group = hero();
  const shown: Ghost = createGhost(source, GHOST.tint, GHOST.opacity);
  const standIn: Object3D = createGhostStandIn().of(source);
  assert.deepEqual([...looksOf(standIn)].toSorted(), [...looksOf(shown.root)].toSorted());
  assert.equal(looksOf(standIn).size, 3);
  assert.equal(worn(standIn).length, 3);
  assert.equal(standIn.parent, null);
  assert.equal(standIn.visible, true);
});

void test('a new stand-in lets go of the one before it', (): void => {
  const ready: GhostStandIn = createGhostStandIn();
  const released: string[] = [];
  const first: Object3D = ready.of(hero());
  for (const material of worn(first)) material.addEventListener('dispose', (): void => void released.push('first'));
  const second: Object3D = ready.of(hero());
  for (const material of worn(second)) material.addEventListener('dispose', (): void => void released.push('second'));
  assert.notEqual(second, first);
  assert.deepEqual(released, ['first', 'first', 'first']);
});
