import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, CylinderGeometry, Vector3 } from 'three';
import { outermost, type Soup } from './mage-cloth-shape.ts';
import { fitLeg, legCraft } from './traveller-legs.ts';
import type { Ornament } from './traveller-regalia.ts';

function boots(): Soup {
  const corners: number[] = [];
  for (const x of [-0.091, 0.091]) {
    const shaft = new CylinderGeometry(0.067, 0.053, 0.49, 24).translate(x, 0.29, -0.065);
    const foot = new BoxGeometry(0.1, 0.078, 0.29).translate(x, 0.039, 0.015);
    for (const mesh of [shaft, foot]) corners.push(...mesh.toNonIndexed().getAttribute('position').array);
  }
  return { corners: Float64Array.from(corners) };
}

function surface(parts: readonly Ornament[], fabric: string): Soup {
  const faces: number[] = [];
  for (const { cut } of parts) {
    if (cut.material !== fabric) continue;
    for (const at of cut.indices) faces.push(...cut.positions.slice(3 * at, 3 * at + 3));
  }
  return { corners: Float64Array.from(faces) };
}

void test('field hose and greaves follow a narrow ankle and full calf, exposing the leather shoe below', (): void => {
  const leather: Soup = boots();
  for (const kind of ['cloth', 'leather', 'mail', 'plate'] as const) {
    const parts = legCraft('Ranger_Feet', leather, kind);
    const shell = surface(parts, kind === 'plate' ? 'steel' : kind === 'mail' ? 'links' : 'strap');
    for (const side of [-1, 1]) {
      const axis: number = side * 0.091;
      const depth = (height: number, x: number, z: number): number =>
        outermost(shell, new Vector3(axis, height, -0.06), new Vector3(side * x, 0, z), 0.12);
      const ankle = depth(0.18, 1, 0);
      const calf = depth(0.377, 1, 0);
      assert.ok(ankle > 0.034 && ankle < 0.044);
      assert.ok(calf > ankle * 1.5 && calf < 0.073);
      assert.ok(depth(0.132, 1, 0) > ankle + 0.002);
      assert.ok(depth(0.47, 1, 0) < calf - 0.003);
      assert.ok(depth(0.377, 0, -1) > depth(0.377, 0, 1) + 0.012);
      for (const y of [0.176, 0.23, 0.318, 0.412]) {
        const base = fitLeg('Ranger_Feet', new Vector3(axis, y, 0.068));
        assert.ok(depth(base.y, 0, 1) > base.z + 0.06);
      }
    }
    for (const { cut } of parts) {
      if (cut.material === 'steel' || cut.material === 'links') {
        assert.ok(cut.positions.every((value: number, index: number): boolean => index % 3 !== 1 || value > 0.1));
      }
    }
    assert.ok(parts.some(({ cut, pin }: Ornament): boolean => cut.material === 'strap' && pin === undefined));
    for (const side of [-1, 1]) {
      const calf = parts.filter(({ cut }: Ornament): boolean => (cut.positions[0] ?? 0) * side > 0 && cut.positions.some((v: number, i: number): boolean => i % 3 === 1 && v > 0.16));
      const anchor = calf[0]?.pin;
      assert.ok(anchor !== undefined && anchor.y > 0.2 && anchor.y < 0.35);
      assert.ok(calf.every(({ pin }: Ornament): boolean => pin?.equals(anchor) === true));
    }
  }
});
