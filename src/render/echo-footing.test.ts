import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { chooseGait } from '../../sim/gait.ts';
import { HUNT } from '../../sim/world/minion-pilot.ts';
import { ECHO_LOOKS } from '../shade/appearance.ts';
import { echoFooting } from './echo-footing.ts';

void test('all four body sizes switch out of a jog for Hideout walks', (): void => {
  const gaits = [{ groundSpeed: 1.14 }, { groundSpeed: 6 }];
  for (const look of ECHO_LOOKS) {
    const walk = chooseGait(gaits, look.stature * 0.92, HUNT.stroll, 1);
    assert.ok(walk !== null && walk.index === 0 && walk.rate > 0.8 && walk.rate < 1.3);
  }
});

void test('footing samples both planted feet at Pip’s scale and releases the lift on recall', (): void => {
  const root = new Group();
  root.scale.setScalar(0.86 * 0.92);
  const left = new Group();
  const right = new Group();
  left.name = 'left';
  right.name = 'right';
  left.position.set(-0.3, 0.1, 0);
  right.position.set(0.3, 0.1, 0);
  root.add(left, right);
  const feet = echoFooting(root, ['left', 'right']);
  right.position.y -= 0.05;
  feet.place(1 / 60, (x): number => x > 0 ? 0.09 : 0, false);
  assert.ok(root.position.y > 0.12 && root.position.y < 0.15);
  root.position.y = 0;
  right.position.y = 0.1;
  feet.place(1 / 60, (): number => 0, true);
  assert.ok(root.position.y < 0.02);
});
