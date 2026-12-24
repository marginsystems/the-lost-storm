import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { bothLimbs, STAND_IN, standInLeg, standInLegs } from './mage-figure-stand-in.ts';
import { footPoint, lastOf, turnAt, type Last, type ToePlan } from './mage-foot.ts';
import { ALMOND, footInHeels, insideHeels } from './mage-heel-styles.ts';
import { UNDER_SHOE } from './mage-heels.ts';
import { bareLeg, footRows, kneeCap, legPoint, legRun, legShares, RUN, sharedRows, tucked, underKnee, type BareLeg } from './mage-leg-run.ts';
import { NET, type LegSide } from './mage-net-shape.ts';
import type { Shares } from './mage-worn-parts.ts';

const SHOE = { last: footInHeels(UNDER_SHOE), end: insideHeels } as const;
const SIDES: readonly LegSide[] = ['left', 'right'];
const TURNS: readonly number[] = Array.from({ length: RUN.sides }, (_: unknown, column: number): number => turnAt(column, RUN.sides));
const UP: Vector3 = new Vector3(0, 1, 0);
const { x: MIDDLE } = STAND_IN.leg.from;
const { radius: RADIUS } = STAND_IN.leg;
const FACET: number = 0.0002;

function outward(at: Vector3): Vector3 {
  return new Vector3(at.x - Math.sign(at.x) * MIDDLE, 0, at.z).normalize();
}

function rowsOf(part: ClothPart): readonly (readonly Vector3[])[] {
  const across: number = RUN.sides + 1;
  const points: readonly Vector3[] = Array.from({ length: part.positions.length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part.positions, index * 3));
  return Array.from({ length: points.length / across }, (_: unknown, row: number): readonly Vector3[] => points.slice(row * across, (row + 1) * across));
}

function far(at: Vector3): number {
  return Math.hypot(at.x - MIDDLE, at.z);
}

function only(joint: string): () => Shares {
  return (): Shares => new Map<string, number>([[joint, 1]]);
}

void test('a bare leg is one piece from under the hem into the shoe, on both sides alike', (): void => {
  const [left, right] = SIDES.map((side: LegSide): ClothPart => bareLeg(standInLegs(), side, SHOE, 'skin', outward));
  const [own, other]: readonly [ClothPart, ClothPart] = [must(left, 'left'), must(right, 'right')];
  assert.equal(own.material, 'skin');
  assert.equal(own.positions.length, other.positions.length);
  for (let index: number = 0; index < own.positions.length; index += 3) {
    assert.ok(Math.abs(must(own.positions[index], 'x') + must(other.positions[index], 'x')) < 1e-6);
    assert.ok(Math.abs(must(own.positions[index + 1], 'y') - must(other.positions[index + 1], 'y')) < 1e-6);
  }
  const heights: readonly number[] = rowsOf(own).map((row: readonly Vector3[]): number => Math.max(...row.map((at: Vector3): number => at.y)));
  assert.ok(Math.abs(must(heights[0], 'top') - RUN.bare.top) < 1e-6);
  assert.ok(must(heights.at(-1), 'end') < 0.13);
});

void test('the outline of the knee has no corner, even where the thigh is a little wider than the shin', (): void => {
  const [wider, step, allowed]: readonly [number, number, number] = [0.002, 0.009, 9];
  assert.ok((Math.atan2(wider, step) * 180) / Math.PI > allowed + 3);
  const leg: BareLeg = standInLeg(wider);
  const rows: readonly number[] = sharedRows(RUN.bare.top, RUN.ankle).filter((height: number): boolean => height > RUN.eased);
  for (const turn of TURNS) {
    const line: readonly Vector3[] = rows.map((height: number): Vector3 => legPoint(leg, turn, height, { ...SHOE, lift: 0 }));
    for (const [index, at] of line.slice(1, -1).entries()) {
      const bend: number = (at.clone().sub(must(line[index], 'above')).angleTo(must(line[index + 2], 'below').clone().sub(at)) * 180) / Math.PI;
      assert.ok(bend < allowed, `${bend} degrees at ${at.y}, ${turn}`);
    }
  }
});

void test('the new knee covers the thigh it is laid over, and stands out most at the kneecap', (): void => {
  const leg: BareLeg = standInLeg(0.002);
  const over = (turn: number, height: number): number => far(legPoint(leg, turn, height, { ...SHOE, lift: 0 })) - RADIUS - 0.002;
  for (const turn of TURNS) for (let height: number = RUN.hem + 0.001; height < RUN.bare.top; height += 0.004) assert.ok(over(turn, height) > -FACET, `${over(turn, height)} at ${height}, ${turn}`);
  assert.ok(over(-7, 0.528) > 0.003);
  assert.ok(over(-7, 0.528) > over(-7, 0.575) + 0.002 && over(-7, 0.528) > over(60, 0.528) + 0.001);
  for (const height of [0.31, 0.6]) assert.ok(Math.abs(far(legPoint(leg, 0, height, { ...SHOE, lift: 0 })) - RADIUS) < 0.007, `${height}`);
});

void test('at its top the skin slips in under the thigh, and takes its light from it', (): void => {
  assert.ok(tucked(RUN.bare.top) < 0 && tucked(RUN.tuck.from) > 0 && tucked(RUN.ankle) > 0);
  for (let height: number = RUN.ankle; height < RUN.bare.top; height += 0.005) assert.ok(tucked(height + 0.005) <= tucked(height));
  const part: ClothPart = bareLeg(standInLegs(), 'left', SHOE, 'skin', (): Vector3 => UP);
  for (const [row, points] of rowsOf(part).entries()) {
    const height: number = must(points[0], 'row').y;
    const light: Vector3 = new Vector3().fromArray(part.normals, row * (RUN.sides + 1) * 3);
    if (height > RUN.tuck.settled) assert.ok(light.distanceTo(UP) < 1e-6, `${height}`);
    else if (height < RUN.tuck.shaded && height > RUN.eased) assert.ok(Math.abs(light.y) < 0.4, `${light.y} at ${height}`);
  }
  assert.ok(must(rowsOf(part)[0], 'top').every((at: Vector3): boolean => far(at) < RADIUS));
});

void test('every layer on the leg has its rows at the same heights, however high it starts', (): void => {
  const { ankle, step, near } = RUN;
  for (const [top, floor] of [[RUN.bare.top, ankle], [0.6038, ankle], [0.7, ankle], [NET.top, 0.226]] as const) {
    const rows: readonly number[] = sharedRows(top, floor);
    assert.deepEqual([rows[0], rows.at(-1)], [top, floor]);
    for (const [index, height] of rows.slice(1).entries()) {
      const gap: number = must(rows[index], 'above') - height;
      assert.ok(gap > near * step - 1e-9 && gap < (1 + near) * step + 1e-9, `${gap} above ${height}`);
      if (height !== floor) assert.ok(Math.abs((height - ankle) / step - Math.round((height - ankle) / step)) < 1e-9, `${height}`);
    }
  }
  for (const end of [10, 14.2, 20]) {
    const rows: readonly number[] = footRows(end);
    assert.equal(rows.at(-1), end);
    assert.equal(new Set<number>(rows).size, rows.length);
    for (const row of rows.slice(0, -1)) assert.ok(row < end && Number.isInteger(row / RUN.foot));
  }
});

void test('skin, net, stocking and boot never dip under one another from the ankle to the thigh', (): void => {
  const leg: BareLeg = standInLeg(0.002);
  const lifts: readonly number[] = [0.0009, 0.0026, 0.0032, 0.0042];
  for (const height of sharedRows(0.58, RUN.ankle)) {
    const rings: readonly (readonly Vector3[])[] = lifts.map((lift: number): readonly Vector3[] => TURNS.map((turn: number): Vector3 => legPoint(leg, turn, height, { last: lastOf(ALMOND, lift), lift })));
    const heart: Vector3 = must(rings[0], 'skin').reduce((sum: Vector3, at: Vector3): Vector3 => sum.add(at), new Vector3()).divideScalar(TURNS.length);
    for (const [index, ring] of rings.slice(1).entries()) {
      const least: number = (must(lifts[index + 1], 'lift') - must(lifts[index], 'lift')) * 0.35;
      for (const [column, at] of ring.entries()) assert.ok(at.distanceTo(heart) - must(must(rings[index], 'under')[column], 'point').distanceTo(heart) > least, `layer ${index + 1} at ${height}, ${TURNS[column]}`);
    }
  }
});

void test('a net closes round the leg with a whole number of meshes, faces outwards and can end above the foot', (): void => {
  for (const side of SIDES) {
    const net: ClothPart = legRun(standInLegs(), side, { ...SHOE, top: NET.top, floor: 0.226, lift: NET.lift, around: NET.meshesAround, along: 1 / NET.meshHeight, material: 'net' });
    assert.ok(Number.isInteger(NET.meshesAround));
    for (const [row, points] of rowsOf(net).entries()) {
      const first: number = row * (RUN.sides + 1);
      assert.ok(must(points[0], 'first').distanceTo(must(points.at(-1), 'last')) < 1e-9);
      assert.ok(Math.abs(Math.abs(must(net.uvs[(first + RUN.sides) * 2], 'last u') - must(net.uvs[first * 2], 'first u')) - NET.meshesAround) < 1e-6);
      for (const [column, at] of points.entries()) assert.ok(new Vector3().fromArray(net.normals, (first + column) * 3).dot(outward(at)) > 0.1, `${side} at ${at.y}`);
    }
    const [a, b, c] = [0, 1, 2].map((slot: number): Vector3 => new Vector3().fromArray(net.positions, must(net.indices[slot], 'corner') * 3));
    const [p, q, r]: readonly [Vector3, Vector3, Vector3] = [must(a, 'a'), must(b, 'b'), must(c, 'c')];
    assert.ok(q.clone().sub(p).cross(r.clone().sub(p)).dot(outward(p)) > 0, `the ${side} net is inside out`);
    assert.ok(Math.abs(Math.min(...rowsOf(net).flat().map(({ y }: Vector3): number => y)) - 0.226) < 1e-6);
  }
});

function without(soup: Soup, gone: (face: readonly number[]) => boolean): Soup {
  const kept: number[] = [];
  for (let at: number = 0; at < soup.corners.length; at += 9) {
    const face: readonly number[] = [...soup.corners.subarray(at, at + 9)];
    if (!gone(face)) kept.push(...face);
  }
  return { corners: Float64Array.from(kept) };
}

void test('a leg that is too short or has a hole in it is reported', (): void => {
  const { leg } = STAND_IN;
  const { shin, thigh } = standInLegs();
  const short: Soup = bothLimbs({ from: leg.from, to: new Vector3(leg.to.x, 0.6, 0), radius: leg.radius });
  assert.throws((): unknown => bareLeg({ shin, thigh: short }, 'left', SHOE, 'skin', outward), /The leg is open at/);
  const holed: Soup = without(thigh, (face: readonly number[]): boolean => Math.abs(must(face[1], 'y') - 0.55) < 0.06 && Math.min(must(face[2], 'z'), must(face[5], 'z'), must(face[8], 'z')) > RADIUS * 0.98);
  assert.throws((): unknown => bareLeg({ shin, thigh: holed }, 'left', SHOE, 'skin', outward), /The leg is open at/);
});

void test('the hold passes from the shin to the thigh across the knee and always adds up', (): void => {
  const held: (at: Vector3) => Shares = legShares(only('thigh'), only('shin'));
  const at = (y: number): Shares => held(new Vector3(0.08, y, 0));
  assert.deepEqual([...at(RUN.hem + 0.01)], [['thigh', 1]]);
  assert.deepEqual([...at(RUN.bends - 0.01)], [['shin', 1]]);
  let before: number = 0;
  for (let y: number = RUN.bends; y <= RUN.hem; y += 0.005) {
    const shares: Shares = at(y);
    const thigh: number = shares.get('thigh') ?? 0;
    assert.ok(Math.abs(thigh + (shares.get('shin') ?? 0) - 1) < 1e-9);
    assert.ok(thigh >= before);
    before = thigh;
  }
});

void test('only the front of the knee is held back by the thigh, and a point over the knee finds the thigh under it', (): void => {
  const leg: BareLeg = standInLeg(0.002);
  const at = (turn: number, height: number): Vector3 => legPoint(leg, turn, height, { ...SHOE, lift: 0.004 });
  assert.ok(Math.abs(kneeCap(leg, at(0, RUN.cap.at)) - RUN.cap.share) < 1e-3);
  for (const [turn, height] of [[180, RUN.cap.at], [120, RUN.cap.at], [0, RUN.cap.at + 0.09], [0, RUN.cap.at - 0.09]] as const) assert.equal(kneeCap(leg, at(turn, height)), 0, `${turn}, ${height}`);
  for (const height of [0.48, 0.53, 0.58]) {
    const under: Vector3 = underKnee(leg, at(20, height));
    assert.ok(Math.abs(far(under) - RADIUS - 0.002) < FACET, `${height}`);
    assert.equal(under.y, height);
  }
  for (const height of [0.4, 0.62]) assert.ok(underKnee(leg, at(20, height)).distanceTo(at(20, height)) < 1e-9, `${height}`);
});

void test('a fold at the top doubles the edge back at the same height', (): void => {
  const fold: number = 0.0018;
  const lift = (height: number): number => (height > 0.6 - fold / 2 ? -0.0006 : 0.0027);
  const rows: readonly (readonly Vector3[])[] = rowsOf(legRun(standInLegs(), 'left', { ...SHOE, top: 0.6, fold, lift, around: 1, along: 1, material: 'hose' }));
  const [inside, edge]: readonly [readonly Vector3[], readonly Vector3[]] = [must(rows[0], 'inside'), must(rows[1], 'edge')];
  for (const [column, at] of edge.entries()) {
    assert.ok(Math.abs(must(inside[column], 'inside').y - at.y - fold) < 1e-6);
    assert.ok(far(must(inside[column], 'inside')) < RADIUS && far(at) > RADIUS + 0.002);
  }
});

const NARROW: ToePlan = { ...ALMOND, half: ALMOND.half * 0.9 };

void test('the leg meets the foot of any shoe at the ankle', (): void => {
  const leg: BareLeg = standInLeg();
  for (const toe of [ALMOND, NARROW]) {
    for (const turn of TURNS) {
      const last: Last = lastOf(toe, UNDER_SHOE);
      const [above, at]: readonly [Vector3, Vector3] = [legPoint(leg, turn, RUN.ankle + 1e-6, { last, lift: 0 }), footPoint(last, 0, turn)];
      assert.ok(above.distanceTo(at) < 1e-4, `${turn}`);
    }
  }
});
