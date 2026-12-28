import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Color, Group, InstancedBufferGeometry, InterleavedBufferAttribute, Mesh, Vector3 } from 'three';
import { shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { BurstOptions } from './particles.ts';
import type { Spray } from './spark-spray.ts';
import { createSpinFire, spinContact, type SpinCut } from './spin-fire.ts';

function drift(reach: number, direction: number): Vector3 {
  const parent: Group = new Group();
  let choose: boolean = true;
  const fire = createSpinFire(parent, (): number => {
    if (!choose) return 0.5;
    choose = false;
    return reach;
  });
  const cut = (x: number): SpinCut => ({ hilt: new Vector3(x, 1, 0), tip: new Vector3(x, 1, direction) });
  fire.kindle(cut(0), cut(0.18), cut(0), 1, 0);
  fire.step(1 / 60, 1 / 60);
  const sparks = must(parent.children[0], 'embers');
  assert.ok(sparks instanceof Mesh && sparks.geometry instanceof InstancedBufferGeometry);
  assert.equal(sparks.geometry.instanceCount, 1);
  const velocity: unknown = sparks.geometry.getAttribute('iThrow');
  assert.ok(velocity instanceof InterleavedBufferAttribute);
  const result: Vector3 = new Vector3().fromBufferAttribute(velocity, 0);
  fire.dispose();
  return result;
}

void test('the edge carries embers in the direction of travel and the tip sheds them out past the blade', (): void => {
  const middle: Vector3 = drift(0.3, 1);
  const far: Vector3 = drift(0.96, 1);
  const near: Vector3 = drift(0.96, -1);
  assert.ok(middle.x > 0 && Math.abs(middle.z) < 1e-5);
  assert.ok(far.x > 0 && far.z > 0);
  assert.ok(near.x > 0 && near.z < 0);
});

void test('flame breaks off at the point of a direct hit and follows the outward cut', (): void => {
  const { content } = shapeArena([]);
  const skill = must(content.skills.get('cleave_millwheel'), 'wheel');
  const hit = { direction: { x: 1, z: 0 }, pos: { x: 2, z: 3 }, burn: false, crit: false, amount: 20, skill };
  const sparks: number[] = [];
  const flames: number[] = [];
  const record = (counts: number[]): Spray => (x: number, y: number, z: number, _color: Color, count: number, opts: Partial<BurstOptions>): void => {
    assert.ok(x < hit.pos.x && y > 0 && z === hit.pos.z);
    assert.ok((opts.dirX ?? 0) > 0 && (opts.dirZ ?? 0) < 0);
    counts.push(count);
  };
  spinContact({ ...hit, burn: true }, record(sparks), record(flames));
  spinContact({ ...hit, amount: 0 }, record(sparks), record(flames));
  spinContact(hit, record(sparks), record(flames));
  spinContact({ ...hit, crit: true }, record(sparks), record(flames));
  for (const counts of [flames, sparks]) {
    assert.equal(counts.length, 2);
    const normal: number = must(counts[0], 'hit');
    assert.ok(normal > 0 && must(counts[1], 'crit') > normal);
  }
});
