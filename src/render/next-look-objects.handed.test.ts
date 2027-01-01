import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene } from 'three';
import { safeToRebuild } from './next-look-objects.ts';

void test('before the switch, a lit thing handed over from outside the scene is prepared, and one that is only hidden in it waits', (): void => {
  const scene: Scene = new Scene();
  const piece: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const carried: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const hidden: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  piece.visible = false;
  hidden.visible = false;
  new Group().add(carried);
  scene.add(hidden);
  const kept: readonly Object3D[] = safeToRebuild(scene, [piece, hidden, carried], true);
  assert.equal(kept.length, 2);
  assert.ok(kept[0] === piece && kept[1] === carried);
});

void test('a thing from outside that shares an unlit material with one on screen is left alone', (): void => {
  const scene: Scene = new Scene();
  const burning: MeshBasicMaterial = new MeshBasicMaterial();
  scene.add(new Mesh(new BoxGeometry(), burning));
  assert.equal(safeToRebuild(scene, [new Mesh(new BoxGeometry(), burning)], true).length, 0);
});
