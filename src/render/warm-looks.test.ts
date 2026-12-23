import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { MeshStandardMaterial } from 'three';
import type { BringsNew, DrawnPrograms } from '../three-kit/drawn-programs.ts';
import type { LooksSeen, WarmLooks } from './warm-looks.ts';
import { createWarmLooks, looksBetween, WARM_LOOKS } from './warm-looks.ts';

function materials(count: number): readonly Material[] {
  return Array.from({ length: count }, (): Material => new MeshStandardMaterial());
}

function drawnBefore(known: readonly Material[]): DrawnPrograms {
  return { newcomers: (): BringsNew => (material: Material): boolean => !known.includes(material), drew: (): void => undefined };
}

void test('a material the graphics card has drawn before weighs almost nothing beside a new one', (): void => {
  const [known, fresh]: readonly [readonly Material[], readonly Material[]] = [materials(4), materials(2)];
  const looks: WarmLooks = createWarmLooks(drawnBefore(known));
  looks.asked([...known, ...fresh]);
  assert.equal(looks.total(), Infinity);
  looks.allAsked();
  assert.ok(Math.abs(looks.total() - (2 + 4 * WARM_LOOKS.knownWeight)) < 1e-9);
  assert.equal(looks.countNew([...known, ...fresh]), 2);
});

void test('each material counts once, when it is first drawn', (): void => {
  const [first, second]: readonly Material[] = materials(2);
  assert.ok(first !== undefined && second !== undefined);
  const looks: WarmLooks = createWarmLooks(undefined);
  looks.see([first, first]);
  const before: LooksSeen = looks.seen();
  assert.deepEqual(before, { fresh: 1, weight: 1 });
  assert.deepEqual(looks.unseen([first, second]), [second]);
  looks.see([first, second]);
  assert.deepEqual(looksBetween(before, looks.seen()), { fresh: 1, weight: 1 });
});

void test('what was asked for and what was drawn come out at the same whole', (): void => {
  const all: readonly Material[] = materials(7);
  const looks: WarmLooks = createWarmLooks(drawnBefore(all.slice(0, 3)));
  looks.asked(all);
  looks.allAsked();
  looks.see(all);
  assert.ok(Math.abs(looks.seen().weight - looks.total()) < 1e-9);
});
