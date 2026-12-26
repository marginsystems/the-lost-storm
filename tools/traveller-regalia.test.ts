import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { regalia } from './traveller-regalia.ts';

function block(width: number, depth: number, x: number, y: number, z: number): Soup {
  const box: BoxGeometry = new BoxGeometry(width, Math.min(width * 0.92, 0.46), depth);
  return { corners: Float64Array.from(box.translate(x, y, z).toNonIndexed().getAttribute('position').array) };
}

const COAT: Soup = block(0.55, 0.2, 0, 1.334, -0.045);
const WRIST: Soup = block(0.115, 0.06, 0.617, 1.447, -0.074);
const CALF: Soup = { corners: Float64Array.from([-0.091, 0.091].flatMap((x: number): number[] => Array.from(block(0.12, 0.115, x, 0.318, -0.069).corners))) };

void test('the chest, belts and boots attach finite skinnable trim only to fitted garments', (): void => {
  for (const name of ['Traveller_Body', 'Traveller_Arm_Skin', 'Peasant_Body', 'Ranger_Belt_1', 'Ranger_Belt_2', 'Ranger_Feet']) {
    const parts = regalia(name, name === 'Ranger_Feet' ? CALF : name === 'Traveller_Arm_Skin' ? WRIST : COAT);
    assert.ok(parts.length > 0, name);
    for (const { cut, pin } of parts) {
      assert.ok(cut.positions.length > 0 && cut.positions.every(Number.isFinite));
      assert.ok(cut.normals.every(Number.isFinite));
      assert.equal(cut.normals.length, cut.positions.length);
      assert.equal(3 * cut.uvs.length, 2 * cut.positions.length);
      assert.ok(cut.indices.every((index: number): boolean => index >= 0 && 3 * index < cut.positions.length));
      if (name === 'Ranger_Feet') {
        const side: number = Math.sign(cut.positions[0] ?? 0);
        assert.ok(cut.positions.every((value: number, index: number): boolean => index % 3 !== 0 || value * side > 0));
      }
      if (pin !== undefined) assert.ok(pin.toArray().every(Number.isFinite));
    }
  }
  const absent: Soup = { corners: new Float64Array() };
  assert.throws((): void => void regalia('Traveller_Body', absent), /Open shoulder/);
  assert.throws((): void => void regalia('Ranger_Feet', absent), /Open calf/);
});
