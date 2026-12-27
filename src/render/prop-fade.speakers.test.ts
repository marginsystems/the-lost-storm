import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { covers, fadeTargets, PROP_FADE } from './prop-fade.ts';

const floor = (): number => 0.2;

void test('hanging cloth yields a clear sight line to nearby faces, excluding distant or absent people', (): void => {
  const hero = { x: 0, z: 0 };
  const guide = { pos: { x: 4, z: 1 }, fade: 1 };
  const eye = { x: 10, y: 12, z: 10 };
  const standard = new Box3(new Vector3(4, 2.3, 1.2), new Vector3(5, 3.2, 2.5));
  assert.equal(covers(eye, fadeTargets(hero, [], [], floor), standard), false);
  const targets = fadeTargets(hero, [], [], floor, [guide]);
  assert.equal(targets[1]?.y, floor() + PROP_FADE.face);
  assert.equal(covers(eye, targets, standard), true);
  assert.equal(fadeTargets(hero, [], [], floor, [{ ...guide, fade: 0 }, { pos: { x: 0, z: PROP_FADE.speakReach + 1 }, fade: 1 }]).length, 1);
});
