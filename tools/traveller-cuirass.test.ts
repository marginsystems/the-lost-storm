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

void test('the winged breastplate fits the coat on both sides of the spine', (): void => {
  for (const width of [0.13, 0.16]) {
    const parts: Ornament[] = cuirassOf(coat(width), 'plate');
    solid(parts);
    const gems = parts.filter(({ cut }: Ornament): boolean => cut.material === 'jewel');
    assert.equal(gems.length, 2);
    const [front, back] = gems.map(({ pin }: Ornament) => pin);
    assert.ok(front && back);
    assert.ok(front.z > width - 0.046 && back.z < -width - 0.046);
    assert.ok(Math.abs(front.x) + Math.abs(back.x) < 1e-6);
    assert.ok(parts.some(({ cut }: Ornament): boolean => cut.material === 'steel'));
  }
});

void test('the light jack and hauberk have a diagonal strap and only the hauberk adds chain', (): void => {
  for (const kind of ['leather', 'mail'] as const) {
    const parts: Ornament[] = cuirassOf(coat(0.14), kind);
    solid(parts);
    assert.ok(parts.some(({ cut }: Ornament): boolean => cut.material === 'strap'));
    assert.equal(parts.some(({ cut }: Ornament): boolean => cut.material === 'links'), kind === 'mail');
    for (const { cut, pin } of parts) if (cut.material === 'jewel') assert.ok(pin && pin.x > 0.04);
  }
});

void test('the hip guards end above the leg and leave the belt buckle visible', (): void => {
  const panels: Ornament[] = tassets(coat(0.14));
  assert.ok(panels.length > 0);
  solid(panels);
  for (const { cut } of panels) {
    const heights = cut.positions.filter((_v: number, i: number): boolean => i % 3 === 1);
    assert.ok(Math.min(...heights) > 0.98);
    assert.ok(Math.max(...heights) < 1.16);
  }
});

void test('the helm has one head pivot, a raised shell and a clear opening for both eyes', (): void => {
  for (const ornate of [true, false]) {
    const pieces = helmCrest(ornate);
    solid(pieces);
    assert.equal(new Set(pieces.map(({ pin }: Ornament) => pin)).size, 1);
    assert.equal(pieces.some(({ cut }: Ornament): boolean => cut.material === 'jewel'), ornate);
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
