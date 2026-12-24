import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D, Scene, Vector3 } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import type { StillGroup } from './still-group.ts';
import { addStanding, stillGroupIn } from './still-group.ts';

class Counted extends Object3D {
  made: number = 0;

  override updateMatrix(): void {
    this.made += 1;
    super.updateMatrix();
  }
}

interface Place {
  readonly scene: Scene;
  readonly level: Group;
  readonly still: StillGroup;
}

function place(): Place {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  return { scene, level, still: stillGroupIn(level) };
}

function counted(x: number): Counted {
  const stone: Counted = new Counted();
  stone.position.set(x, 0, 0);
  return stone;
}

function standsAt(object: Object3D): number[] {
  return new Vector3().setFromMatrixPosition(object.matrixWorld).toArray();
}

void test('a still thing gets its place in the world once, a loose one on every update of the scene', (): void => {
  const { scene, level, still } = place();
  const stone: Counted = counted(3);
  const loose: Counted = counted(5);
  still.add(stone);
  level.add(loose);
  for (let frame: number = 0; frame < 10; frame += 1) scene.updateMatrixWorld();
  assert.deepEqual([stone.made, loose.made], [1, 10]);
  assert.deepEqual([standsAt(stone), standsAt(loose)], [[3, 0, 0], [5, 0, 0]]);
});

void test('what stands under a still thing is placed with it', (): void => {
  const { scene, still } = place();
  const shelf: Counted = counted(3);
  const jar: Counted = counted(1);
  shelf.add(jar);
  still.add(shelf);
  scene.updateMatrixWorld();
  assert.deepEqual(standsAt(jar), [4, 0, 0]);
});

void test('a thing that arrives later is placed by the next update', (): void => {
  const { scene, still } = place();
  still.add(counted(3));
  scene.updateMatrixWorld();
  const late: Counted = counted(7);
  const later: Counted = counted(8);
  still.add(late, later);
  scene.updateMatrixWorld();
  scene.updateMatrixWorld();
  assert.deepEqual([standsAt(late), standsAt(later)], [[7, 0, 0], [8, 0, 0]]);
  assert.deepEqual([late.made, later.made], [1, 1]);
});

void test('ground that drifts stays outside, so it goes on sinking and rising', (): void => {
  const { scene, level, still } = place();
  const floor: Counted = counted(3);
  const drift: Counted = counted(5);
  addStanding(still, level, [floor, drift], [drift]);
  scene.updateMatrixWorld();
  drift.position.y = -2;
  scene.updateMatrixWorld();
  assert.deepEqual([floor.parent, drift.parent], [still, level]);
  assert.deepEqual(standsAt(drift), [5, -2, 0]);
});

void test('a direct question for the place of a still thing is still answered from its position', (): void => {
  const { scene, still } = place();
  const stone: Counted = counted(3);
  still.add(stone);
  scene.updateMatrixWorld();
  stone.position.x = 9;
  assert.deepEqual(stone.getWorldPosition(new Vector3()).toArray(), [9, 0, 0]);
});

void test('three still forces every matrix under a scene each frame, which is what the group stops', (): void => {
  const object: string = threeSource('core', 'Object3D.js');
  assert.deepEqual(missingLines(object, ['if ( this.matrixAutoUpdate ) this.updateMatrix();', 'if ( this.matrixWorldNeedsUpdate || force ) {', 'child.updateMatrixWorld( force );', 'this.matrixWorldNeedsUpdate = true;']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['if ( scene.matrixWorldAutoUpdate === true ) scene.updateMatrixWorld();']), []);
});
