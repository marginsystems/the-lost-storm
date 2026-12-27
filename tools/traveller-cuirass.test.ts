import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { cuirassOf, helmCrest, tassets } from './traveller-cuirass.ts';
import type { Ornament } from './traveller-regalia.ts';

function coat(radius: number): Soup {
  const form = new CylinderGeometry(radius, radius, 0.76, 48, 1, true);
  const positions = form.translate(0, 1.25, -0.046).toNonIndexed().getAttribute('position');
  return { corners: Float64Array.from(positions.array) };
}

function solid(pieces: readonly Ornament[]): void {
  for (const { cut } of pieces) {
    assert.ok(cut.indices.length > 0);
    assert.ok(cut.positions.every(Number.isFinite));
    assert.ok(cut.normals.every(Number.isFinite));
    assert.ok(cut.uvs.every(Number.isFinite));
    assert.equal(cut.normals.length, cut.positions.length);
    assert.equal(3 * cut.uvs.length, 2 * cut.positions.length);
  }
}

void test('the breastplate curves over the chest and draws in at the waist on each coat size', (): void => {
  for (const width of [0.13, 0.16]) {
    const parts: Ornament[] = cuirassOf(coat(width), 'plate', width > 0.14);
    solid(parts);
    let front: number = 0;
    let back: number = 0;
    let hem: number = 0;
    for (const { cut } of parts) {
      assert.equal(cut.material, 'steel');
      for (let i: number = 0; i < cut.positions.length; i += 3) {
        const x: number = cut.positions[i] ?? 0;
        const y: number = cut.positions[i + 1] ?? 0;
        const z: number = (cut.positions[i + 2] ?? 0) + 0.046;
        front = Math.max(front, z - width);
        back = Math.max(back, -z - width);
        if (y < 1.26) hem = Math.max(hem, Math.hypot(x, z) - width);
      }
    }
    assert.ok(front > 0.018 && front < 0.034);
    assert.ok(back > 0.003 && back < 0.015);
    assert.ok(hem > 0.004 && hem < 0.011);
    for (const side of [-1, 1]) assert.ok(parts.some(({ pin }: Ornament): boolean => pin !== undefined && pin.x * side > width));
  }
});

void test('the leather jack fastens with cord while the hauberk has a bound mail shirt', (): void => {
  for (const kind of ['leather', 'mail'] as const) {
    const parts: Ornament[] = cuirassOf(coat(0.14), kind);
    solid(parts);
    assert.ok(parts.some(({ cut }: Ornament): boolean => cut.material === 'strap'));
    assert.equal(parts.some(({ cut }: Ornament): boolean => cut.material === 'links'), kind === 'mail');
    assert.equal(parts.some(({ cut }: Ornament): boolean => cut.material === 'lining'), kind === 'leather');
    assert.ok(parts.every(({ cut }: Ornament): boolean => ['links', 'strap', 'lining'].includes(cut.material)));
  }
});

void test('the hip guards end above the leg and leave the belt buckle visible', (): void => {
  const panels: Ornament[] = tassets(coat(0.14));
  assert.equal(panels.filter(({ cut }: Ornament): boolean => cut.material === 'strap').length, 4);
  solid(panels);
  for (const { cut } of panels) {
    const heights = cut.positions.filter((_v: number, i: number): boolean => i % 3 === 1);
    assert.ok(Math.min(...heights) > 0.98);
    assert.ok(Math.max(...heights) < 1.16);
    assert.ok(cut.positions.every((x: number, i: number): boolean => i % 3 !== 0 || Math.abs(x) > 0.025));
  }
});

void test('the helm has one head pivot, a raised shell and a clear opening for both eyes', (): void => {
  for (const ornate of [true, false]) {
    const pieces = helmCrest(ornate);
    solid(pieces);
    assert.equal(new Set(pieces.map(({ pin }: Ornament) => pin)).size, 1);
    assert.ok(pieces.every(({ cut }: Ornament): boolean => cut.material === 'steel'));
    let peak: number = 0;
    for (const { cut } of pieces) {
      for (let i: number = 0; i < cut.positions.length; i += 3) {
        const x = Math.abs(cut.positions[i] ?? 0);
        const y = cut.positions[i + 1] ?? 0;
        const z = cut.positions[i + 2] ?? 0;
        peak = Math.max(peak, y);
        assert.ok(y < 1.66 || y > 1.71 || z < 0.09 || x < 0.02 || x > 0.068);
      }
    }
    assert.ok(peak > 1.82);
  }
});
