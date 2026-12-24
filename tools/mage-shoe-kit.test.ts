import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { BARE_TOES } from './mage-bare-foot.ts';
import { STAND_IN, standInLeg } from './mage-figure-stand-in.ts';
import { ALMOND } from './mage-heel-styles.ts';
import { SHOE, toplineAt, type FootPlace } from './mage-heels.ts';
import { RUN, sharedRows } from './mage-leg-run.ts';
import { alongAt, between, bootOf, clothOf, cordOn, footbedOf, heightAt, KIT, overLeg, plateOn, ribbonOn, ringAt, shellOn, shoeRows, spotOver, type Over } from './mage-shoe-kit.ts';
import { steps, type Grid, type Spot } from './mage-tailor.ts';

const OVER: Over = overLeg(standInLeg(), ALMOND);
const { x: MIDDLE } = STAND_IN.leg.from;
const CALF: number = -7;
const SMALL: number = 1e-6;
const AROUND: readonly number[] = steps(24).slice(1).map((share: number): number => share * 360 - 180);

function far(at: Vector3): number {
  return Math.hypot(at.x - MIDDLE, at.z);
}

function skinFar(along: number, turn: number): number {
  return far(OVER(along, turn, -KIT.shaft));
}

function tip(points: readonly Vector3[]): number {
  return Math.max(...points.map(({ z }: Vector3): number => z));
}

function rowOf(grid: Grid, row: number): readonly Vector3[] {
  return must(grid.at(row), `row ${row}`);
}

void test('a place on the leg is counted upwards from the ankle and back again', (): void => {
  assert.equal(alongAt(RUN.ankle), 0);
  assert.ok(alongAt(RUN.ankle + 0.1) < 0);
  for (const height of [0.2, 0.27, 0.4, 0.61]) assert.ok(Math.abs(heightAt(alongAt(height)) - height) < SMALL);
});

void test('a boot has its rows where the leg under it has them, so the leg can never show through between two', (): void => {
  for (const top of [-1.35, -5.6, CALF, -23.4]) {
    const rows: readonly number[] = shoeRows(top);
    assert.ok(Math.abs(must(rows[0], 'top') - top) < SMALL);
    assert.equal(rows.at(-1), KIT.tip);
    for (const [index, row] of rows.slice(1).entries()) assert.ok(row > must(rows[index], 'above'), `${row}`);
    const leg: readonly number[] = sharedRows(RUN.bare.top, RUN.ankle);
    for (const row of rows.slice(1).filter((along: number): boolean => along < 0 && heightAt(along) < RUN.bare.top)) assert.ok(leg.some((height: number): boolean => Math.abs(height - heightAt(row)) < SMALL), `${row}`);
  }
  for (const row of shoeRows(2.5)) assert.ok(row >= 2.5 && (Number.isInteger(row / RUN.foot)));
});

void test('a boot stands off her leg, dips lower where its top line does, and folds in over its edge', (): void => {
  const topline: readonly number[] = [-5, -5.5, -6.5, -7];
  const { grid } = bootOf(OVER, { toe: ALMOND, heel: [], breast: 3, topline });
  const across: readonly number[] = steps(RUN.sides).map((share: number): number => share * 360 - 180);
  for (const [column, turn] of across.entries()) {
    const top: number = toplineAt(topline, turn);
    const [inside, edge, first]: readonly Vector3[] = [0, 1, 2].map((row: number): Vector3 => must(rowOf(grid, row)[column], 'corner'));
    assert.ok(Math.abs(must(first, 'top').y - heightAt(top)) < SMALL, `${turn}`);
    assert.ok(far(must(edge, 'edge')) < far(must(first, 'top')) - KIT.rim.edge * 0.9);
    assert.ok(must(inside, 'inside').y < must(first, 'top').y - 0.01 && far(must(inside, 'inside')) < far(must(first, 'top')) - 0.002);
  }
  for (const row of grid.slice(2)) for (const at of row) if (at.y > RUN.eased) assert.ok(far(at) > skinFar(alongAt(at.y), 0) - 0.004);
});

void test('a spot on a shoe looks away from her leg and foot on every side', (): void => {
  for (const along of [-12, -4, -1, 1, 5, 9, 13]) {
    for (const turn of [-150, -90, -30, 0, 60, 120, 180]) {
      const { at, normal }: Spot = spotOver(OVER, { along, turn }, 0);
      assert.ok(Math.abs(normal.length() - 1) < SMALL);
      const heart: Vector3 = AROUND.reduce((sum: Vector3, round: number): Vector3 => sum.add(OVER(along, round, 0)), new Vector3()).divideScalar(AROUND.length);
      assert.ok(at.clone().sub(heart).normalize().dot(normal) > 0.4, `${along}, ${turn}`);
    }
  }
});

void test('a plate bulges in the middle and closes down onto the shoe all round its edge', (): void => {
  const { grid } = plateOn(OVER, { at: (u: number, v: number): FootPlace => ({ along: CALF + v * 2, turn: u * 80 - 40 }), across: 8, along: 6, thick: 0.004 });
  for (const [row, line] of grid.entries()) {
    for (const at of line.filter((_: Vector3, column: number): boolean => row === 0 || row === grid.length - 1 || column === 0 || column === line.length - 1)) assert.ok(far(at) < far(OVER(alongAt(at.y), 0, 0)) + 0.0006);
  }
  const middle: Vector3 = must(rowOf(grid, Math.floor(grid.length / 2))[5], 'middle');
  assert.ok(Math.abs(far(middle) - far(OVER(alongAt(middle.y), 0, 0)) - 0.004) < 0.0004);
});

void test('a strap round the leg closes on itself, keeps its width and lies over the shoe', (): void => {
  const [wide, thick]: readonly [number, number] = [0.008, 0.002];
  const { grid } = ribbonOn(OVER, { path: ringAt(CALF), wide, thick, pieces: 40 });
  for (const [column, at] of rowOf(grid, 0).entries()) assert.ok(at.distanceTo(must(rowOf(grid, -1)[column], 'end')) < SMALL);
  for (const row of grid) {
    const [low, , middle, , high]: readonly Vector3[] = row;
    assert.ok(Math.abs(must(low, 'low').distanceTo(must(high, 'high')) - wide) < 0.0003);
    assert.ok(far(must(middle, 'middle')) > far(OVER(CALF, 0, 0)) + thick * 0.8);
    assert.ok(far(must(low, 'low')) < far(OVER(CALF, 0, 0)) + 0.0004);
  }
});

void test('a path from one side to the other starts and ends where it is told, and a ring goes once round', (): void => {
  const path: (share: number) => FootPlace = between({ along: 2, turn: -90 }, { along: 4, turn: 90 }, (share: number): number => share * (1 - share));
  assert.deepEqual([path(0), path(1)], [{ along: 2, turn: -90 }, { along: 4, turn: 90 }]);
  assert.ok(Math.abs(path(0.5).along - 3.25) < SMALL);
  const ring: (share: number) => FootPlace = ringAt((turn: number): number => turn / 100);
  assert.equal(ring(1).turn - ring(0).turn, 360);
  assert.ok(Math.abs(ring(0.5).along - ring(0.5).turn / 100) < SMALL);
});

void test('a cord sinks into the shoe with part of its thickness, so it never floats', (): void => {
  const radius: number = 0.0016;
  const { positions } = cordOn(OVER, 'leather', steps(24).slice(0, -1).map((share: number): FootPlace => ({ along: CALF, turn: share * 360 - 180 })), radius, { closed: true });
  const outs: readonly number[] = Array.from({ length: positions.length / 3 }, (_: unknown, index: number): number => far(new Vector3().fromArray(positions, index * 3)) - far(OVER(CALF, 0, 0)));
  assert.ok(Math.min(...outs) < 0);
  assert.ok(Math.max(...outs) > radius && Math.max(...outs) < radius * 2.2);
});

void test('a toe cap begins on its line and lies over the tip of the shoe', (): void => {
  const [from, lift]: readonly [number, number] = [14.5, 0.0014];
  const { grid } = shellOn(OVER, { from: (): number => from, lift, rows: 8 });
  for (const [column, at] of rowOf(grid, 1).entries()) assert.ok(at.distanceTo(OVER(from, (column / RUN.sides) * 360 - 180, lift)) < SMALL);
  assert.ok(tip(grid.flat()) > tip(steps(40).map((share: number): Vector3 => OVER(from + share * (KIT.tip - from), 0, 0))) + lift * 0.6);
});

void test('a sandal bed lies right under her foot and shows its rim round it', (): void => {
  const bed: Grid = footbedOf({ outline: BARE_TOES, from: 7.05, rows: 24, arch: 0.003, ball: 0.005, rim: 0.0013 }).grid;
  for (const [index, row] of bed.entries()) {
    const [rim, under, top]: readonly [Vector3, Vector3, Vector3] = [must(row[0], 'rim'), must(row[3], 'under'), must(row[8], 'middle')];
    assert.ok(top.distanceTo(under) > 0.0025 && under.y > 0 && rim.y > top.y + 0.0005, `row ${index}`);
    if (index > bed.length - 6) assert.ok(top.y < BARE_TOES.low + BARE_TOES.spring + SHOE.lift, `row ${index}`);
  }
});

void test('leather, suede and satin carry their own weave, and metal none', (): void => {
  const cloth = bootOf(OVER, { toe: ALMOND, heel: [], breast: 3, topline: [2.5, 1, 0] });
  const widest = (material: string): number => Math.max(...clothOf(material, cloth).uvs.map(Math.abs));
  assert.ok(widest('leather') > widest('suede') && widest('suede') > widest('steel') * 5);
});
