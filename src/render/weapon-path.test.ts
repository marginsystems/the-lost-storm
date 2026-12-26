import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { BLADE_PATH } from './blade-path.ts';
import type { Blade } from './blade-sampler.ts';
import { createWeaponPath, WEAPON_PATH } from './weapon-path.ts';

function sword(): Blade {
  const hand: Group = new Group();
  hand.position.set(5, 2, 7);
  const holder: Group = new Group();
  hand.add(holder);
  return { holder, hilt: new Vector3(0, 0, 0.25), tip: new Vector3(0, 0, 1.25), size: 1 };
}

for (const hz of [30, 60, 120, 144]) {
  void test('the live edge follows a moving weapon without shortening it at ' + String(hz) + ' Hz', (): void => {
    const blade: Blade = sword();
    const path = createWeaponPath();
    const at: Vector3 = new Vector3();
    for (let frame: number = 0; frame <= hz; frame += 1) {
      blade.holder.rotation.y = 8 * frame / hz;
      blade.holder.position.x = frame / hz;
      const traced: boolean = path.record(blade, frame / hz);
      if (frame < hz / 2) continue;
      assert.ok(traced);
      const tip = must(path.path.frames.at(-1), 'tip').tip;
      at.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
      assert.ok(Math.hypot(tip.x - at.x, tip.y - at.y, tip.z - at.z) < 1e-6);
    }
    assert.equal(path.path.frames.length, BLADE_PATH.segments + 1);
    assert.ok(Math.abs(must(path.path.frames[0], 'first').time - (1 - WEAPON_PATH.span)) < 1e-6);
    for (const { tip, hilt } of path.path.frames) assert.ok(Math.abs(Math.hypot(tip.x - hilt.x, tip.y - hilt.y, tip.z - hilt.z) - 1) < 1e-6);
  });
}

void test('a slow hand, hit stop, teleport and interrupted swing cannot paint a ribbon across the room', (): void => {
  const blade: Blade = sword();
  const path = createWeaponPath();
  assert.equal(path.record(blade, 0), false);
  blade.holder.position.x = 0.01;
  assert.equal(path.record(blade, 0.02), false);
  blade.holder.position.x = 0.5;
  assert.equal(path.record(blade, 0.02), false);
  assert.equal(path.record(blade, 0.04), true);
  blade.holder.position.x = 10;
  assert.equal(path.record(blade, 0.06), false);
  blade.holder.position.x = 11;
  assert.equal(path.record(blade, 1), false);
  blade.holder.position.x = 12;
  assert.equal(path.record(blade, 0), false);
  path.reset();
  blade.holder.position.x = 13;
  assert.equal(path.record(blade, 0.01), false);
});
