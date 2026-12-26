import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import { regalia } from './traveller-regalia.ts';

void test('the Traveller collar stays below the chin and leaves the chest clasps clear', (): void => {
  const coat: BoxGeometry = new BoxGeometry(0.55, 0.46, 0.2).translate(0, 1.334, -0.045);
  const corners: Float64Array = Float64Array.from(coat.toNonIndexed().getAttribute('position').array);
  const front: number[] = [];
  for (const { cut, color, collar, wear } of regalia('Traveller_Body', { corners })) {
    if (collar !== true) continue;
    assert.notEqual(cut.material, 'trim');
    assert.ok(color.b >= color.r && color.g >= color.r);
    if (wear !== undefined) {
      assert.equal(wear.length * 3, cut.positions.length);
      assert.ok(Math.min(...wear) > 0 && Math.max(...wear) > Math.min(...wear));
    }
    for (let i: number = 0; i < cut.positions.length; i += 3) {
      if (Math.abs(cut.positions[i] ?? 1) < 0.018 && (cut.positions[i + 2] ?? 0) > 0) front.push(cut.positions[i + 1] ?? 0);
    }
  }
  assert.ok(front.length > 0);
  assert.ok(Math.max(...front) < 1.58);
  assert.ok(Math.min(...front) > 1.47);
});
