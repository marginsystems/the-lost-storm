import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Vector3 } from 'three';
import type { BodyRecoil } from './body-recoil.ts';
import { createBodyRecoil } from './body-recoil.ts';

const DT: number = 1 / 60;
const FRAMES: number = 90;

void test('a body that notices the hero rears back smoothly, never in one frame, and settles where it stood', (): void => {
  const root: Group = new Group();
  const chest: Bone = new Bone();
  const head: Bone = new Bone();
  chest.position.y = 1;
  head.position.y = 0.5;
  root.add(chest);
  chest.add(head);
  const recoil: BodyRecoil = createBodyRecoil({ chest: [chest], head, arms: [] });
  const headX = (): number => {
    root.updateMatrixWorld(true);
    return head.getWorldPosition(new Vector3()).x;
  };
  recoil.rear({ x: 1, z: 0, strength: 1 });
  let last: number = headX();
  let furthest: number = 0;
  let quickest: number = 0;
  for (let frame: number = 0; frame < FRAMES; frame += 1) {
    recoil.step(DT);
    recoil.apply();
    const at: number = headX();
    quickest = Math.max(quickest, Math.abs(at - last));
    furthest = Math.max(furthest, at);
    last = at;
  }
  assert.ok(furthest > 0.06, `reared ${furthest}`);
  assert.ok(quickest < furthest * 0.6, `moved ${quickest} in one frame`);
  assert.ok(Math.abs(last) < 1e-6);
});
