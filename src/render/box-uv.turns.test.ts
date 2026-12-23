import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { addBoxUvs } from './box-uv.ts';
import type { TurnGate } from './paced-work.ts';

function bareMesh(): Mesh {
  const box: BoxGeometry = new BoxGeometry(1, 1, 1);
  box.deleteAttribute('uv');
  return new Mesh(box, new MeshStandardMaterial());
}

void test('every mesh with no UVs waits for its own turn, so a heavy model is spread over frames', async (): Promise<void> => {
  const bare: readonly Mesh[] = [bareMesh(), bareMesh(), bareMesh()];
  const textured: Mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  const before: BufferGeometry = textured.geometry;
  const root: Group = new Group();
  root.add(...bare, textured);
  const projected = (): number => bare.filter((mesh: Mesh): boolean => mesh.geometry.hasAttribute('uv')).length;
  const doneAtTurn: number[] = [];
  const gate: TurnGate = {
    turn: (): Promise<void> => {
      doneAtTurn.push(projected());
      return Promise.resolve();
    },
    hurry: <T>(work: Promise<T>): Promise<T> => work,
  };
  await addBoxUvs(root, gate);
  assert.deepEqual(doneAtTurn, [0, 1, 2]);
  assert.equal(projected(), 3);
  assert.equal(textured.geometry, before);
});
