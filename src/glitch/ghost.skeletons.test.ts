import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Bone, Group, Skeleton, SkinnedMesh } from 'three';
import { createGhostStandIn, type GhostStandIn } from './ghost.ts';

void test('replacing a stand-in releases its shared bone texture and leaves the hero intact', (): void => {
  const source: Group = new Group();
  const bone: Bone = new Bone();
  const bodyMesh: SkinnedMesh = new SkinnedMesh();
  bodyMesh.bind(new Skeleton([bone]));
  source.add(bodyMesh, bodyMesh.clone(), bone);
  bodyMesh.skeleton.computeBoneTexture();
  const ready: GhostStandIn = createGhostStandIn();
  const first: Object3D = ready.of(source);
  const skin: Object3D | undefined = first.children[0];
  const coat: Object3D | undefined = first.children[1];
  assert.ok(skin instanceof SkinnedMesh && coat instanceof SkinnedMesh);
  assert.notEqual(skin.skeleton, bodyMesh.skeleton);
  skin.skeleton.computeBoneTexture();
  let releases: number = 0;
  skin.skeleton.boneTexture?.addEventListener('dispose', (): void => {
    releases += 1;
  });
  ready.of(source);
  assert.equal(releases, 1);
  assert.equal(skin.skeleton.boneTexture, null);
  assert.equal(coat.skeleton, skin.skeleton);
  assert.ok(bodyMesh.skeleton.boneTexture);
  bodyMesh.skeleton.dispose();
});
