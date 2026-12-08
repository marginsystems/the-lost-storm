import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_DYNAMICS, rigDynamics } from './parse-rig-dynamics.ts';
import { ContentError } from './read.ts';

function chain(): Record<string, unknown> {
  return { bones: ['tail.001', 'tail.002'], stiffness: 60, tipStiffness: 4, damping: 3, drag: 1, gravity: 1, wind: 1, radius: 0.04, maxAngleDegrees: 80 };
}

void test('a rig with no dynamics has no chains and no colliders', (): void => {
  assert.equal(rigDynamics(undefined, 'rig.dynamics'), NO_DYNAMICS);
});

void test('chains and capsule colliders are read as authored', (): void => {
  const read = rigDynamics({ chains: [chain()], colliders: [{ from: 'thigh.L', to: 'shin.L', radius: 0.07 }] }, 'rig.dynamics');
  assert.deepEqual(read, { chains: [chain()], colliders: [{ from: 'thigh.L', to: 'shin.L', radius: 0.07 }] });
  assert.deepEqual(rigDynamics({ chains: [chain()] }, 'rig.dynamics').colliders, []);
});

void test('an empty chain, a negative stiffness, a wide angle or a flat collider is refused', (): void => {
  assert.throws((): unknown => rigDynamics({ chains: [{ ...chain(), bones: [] }] }, 'rig.dynamics'), ContentError);
  assert.throws((): unknown => rigDynamics({ chains: [{ ...chain(), stiffness: -1 }] }, 'rig.dynamics'), ContentError);
  assert.throws((): unknown => rigDynamics({ chains: [{ ...chain(), maxAngleDegrees: 200 }] }, 'rig.dynamics'), ContentError);
  assert.throws((): unknown => rigDynamics({ chains: [chain()], colliders: [{ from: 'a', to: 'b', radius: 0 }] }, 'rig.dynamics'), ContentError);
});
