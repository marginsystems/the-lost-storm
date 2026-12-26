import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry } from 'three';
import { beltKit } from './traveller-kit.ts';
import type { Ornament } from './traveller-regalia.ts';

void test('each leather bag follows one seat on the belt, clear of the centre clasps', (): void => {
  const form = new CylinderGeometry(0.14, 0.14, 0.27, 48, 1, true);
  const positions = form.translate(0, 1.15, -0.046).toNonIndexed().getAttribute('position');
  const kit: Ornament[] = beltKit({ corners: Float64Array.from(positions.array) });
  const seats = new Set(kit.map(({ pin }: Ornament) => pin));
  assert.equal(seats.size, 2);
  for (const seat of seats) {
    assert.ok(seat && Math.abs(seat.x) > 0.08 && seat.y > 1.14 && seat.y < 1.21);
    const parts = kit.filter(({ pin }: Ornament): boolean => pin === seat);
    assert.deepEqual(new Set(parts.map(({ cut }: Ornament): string => cut.material)), new Set(['strap', 'trim']));
    for (const { cut } of parts) assert.ok(cut.positions.every(Number.isFinite));
  }
});
