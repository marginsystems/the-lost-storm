import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { footPoint, lastOf, turnAt, type Last } from './mage-foot.ts';
import { HEELS } from './mage-heel-styles.ts';
import { heelOf, SHOE, shoeOf, skinTop, soleOf, strapOf, toplineAt, UNDER_SHOE, upperOf, type Fitted, type ShoePlan } from './mage-heels.ts';
import type { Cloth } from './mage-tailor.ts';

const PLANS: readonly (readonly [string, ShoePlan])[] = Object.entries(HEELS);
const TURNS: readonly number[] = Array.from({ length: 36 }, (_: unknown, index: number): number => turnAt(index, 36));
const FLOOR: number = 0.0011;

function wide(row: readonly Vector3[]): number {
  return Math.max(...row.map((at: Vector3): number => at.x)) - Math.min(...row.map((at: Vector3): number => at.x));
}

function spread(last: Last): number {
  return footPoint(last, 12, 90).x - footPoint(last, 12, -90).x;
}

function lowest(cloth: Cloth): number {
  return Math.min(...cloth.grid.flat().map((at: Vector3): number => at.y));
}

void test('every heel stands on the floor, and so does the ball of the sole', (): void => {
  for (const [name, plan] of PLANS) {
    for (const cloth of [heelOf(plan), soleOf(plan)]) {
      const foot: number = lowest(cloth);
      assert.ok(foot > -FLOOR && foot < FLOOR, `${name} stands at ${foot}`);
    }
  }
});

void test('a heel narrows from the seat to its tip and is closed underneath', (): void => {
  for (const [name, plan] of PLANS) {
    const { grid } = heelOf(plan);
    const [top, tip, under]: readonly [readonly Vector3[], readonly Vector3[], readonly Vector3[]] = [must(grid[0], name), must(grid.at(-2), name), must(grid.at(-1), name)];
    assert.ok(wide(top) > wide(tip) * 1.7, name);
    assert.ok(wide(under) < 1e-9, name);
  }
});

void test('the shoe covers the skin that ends inside it, and nothing of the skin ends in the open', (): void => {
  for (const [name, plan] of PLANS) {
    const [skin, shoe]: readonly [Last, Last] = [lastOf(plan.toe, UNDER_SHOE), lastOf(plan.toe, SHOE.lift)];
    for (const turn of TURNS) {
      const [mouth, end]: readonly [number, number] = [toplineAt(plan.topline, turn), skinTop(plan, turn)];
      assert.ok(end > mouth + 0.4, `${name}: her skin shows its edge at ${turn}`);
      assert.ok(end < skin.length - 1, name);
    }
    assert.ok(spread(shoe) > spread(skin) + SHOE.lift, name);
  }
});

void test('the mouth of a pump is deepest over the toes and highest at the back of her heel', (): void => {
  for (const [name, plan] of PLANS) {
    for (let turn: number = 0; turn < 180; turn += 5) {
      assert.ok(toplineAt(plan.topline, turn + 5) <= toplineAt(plan.topline, turn) + 1e-9, `${name} at ${turn}`);
      assert.equal(toplineAt(plan.topline, -turn), toplineAt(plan.topline, turn), name);
    }
  }
});

void test('a shoe is three parts in one leather, and only the heel is held stiff', (): void => {
  const parts: readonly Fitted[] = shoeOf(HEELS.nurse, 'patent');
  assert.deepEqual(parts.map(({ hold }: Fitted): Fitted['hold'] => hold), ['foot', 'foot', 'heel']);
  for (const { part } of parts) {
    assert.equal(part.material, 'patent');
    for (const value of [...part.positions, ...part.normals]) assert.ok(Number.isFinite(value));
  }
});

void test('a strap lies on the outside of the shoe it crosses', (): void => {
  const plan: ShoePlan = HEELS.maid;
  const { grid } = strapOf(plan, { at: (u: number, v: number): { along: number; turn: number } => ({ along: 9 + v * 0.6, turn: -90 + u * 180 }), thick: 0.002, over: 0.0012, across: 12, along: 2 });
  const top: number = footPoint(lastOf(plan.toe, 0), 9.3, 0).y;
  assert.ok(Math.max(...grid.flat().map((at: Vector3): number => at.y)) > top + 0.002);
  assert.ok(upperOf(plan).grid.length > SHOE.rows);
});
