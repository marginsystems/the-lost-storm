import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { radians, type ClothPart } from './mage-cloth-shape.ts';
import { standInLeg, standInLegs } from './mage-figure-stand-in.ts';
import { ankleBand, FOOTLESS, footless, greaveHose, greaveLift, HELD_EDGE, UNDER_GREAVES } from './mage-footless.ts';
import { footInHeels, insideHeels } from './mage-heel-styles.ts';
import { UNDER_SHOE } from './mage-heels.ts';
import { legPoint, legRun, RUN, type RunPlan } from './mage-leg-run.ts';
import { NET } from './mage-net-shape.ts';

const SHOE = { last: footInHeels(UNDER_SHOE), end: insideHeels } as const;
const HOSE: RunPlan = greaveHose(SHOE, 'hose');
const NETS: Pick<RunPlan, 'last' | 'lift'> = { last: SHOE.last, lift: NET.lift };

function pointsOf({ positions }: ClothPart): readonly Vector3[] {
  return Array.from({ length: positions.length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(positions, index * 3));
}

function heights(part: ClothPart): readonly number[] {
  return pointsOf(part).map(({ y }: Vector3): number => y);
}

void test('nets and dark stockings without a foot end above the ankle, and are the whole ones everywhere else', (): void => {
  const [whole, cut] = [legRun(standInLegs(), 'left', HOSE), legRun(standInLegs(), 'left', footless(HOSE))];
  assert.ok(Math.min(...heights(whole)) < 0.04);
  assert.ok(Math.abs(Math.min(...heights(cut)) - FOOTLESS.floor) < 1e-6);
  assert.ok(FOOTLESS.floor > RUN.ankle + 0.01);
  const known: ReadonlySet<string> = new Set<string>(pointsOf(whole).map((at: Vector3): string => at.toArray().map((value: number): string => value.toFixed(6)).join()));
  for (const at of pointsOf(cut)) if (at.y > FOOTLESS.floor + 1e-6) assert.ok(known.has(at.toArray().map((value: number): string => value.toFixed(6)).join()), `${at.y}`);
});

void test('a band holds the cut edge at her ankle on both legs', (): void => {
  for (const [side, sign] of [['left', 1], ['right', -1]] as const) {
    const band: ClothPart = ankleBand(standInLegs(), side, NETS, 'band');
    const all: readonly number[] = heights(band);
    assert.ok(Math.abs(Math.min(...all) - FOOTLESS.floor) < 1e-6);
    assert.ok(Math.abs(Math.max(...all) - FOOTLESS.floor - FOOTLESS.band.high) < 1e-6);
    for (const at of pointsOf(band)) assert.ok(at.x * sign > 0);
    for (let slot: number = 0; slot < band.normals.length; slot += 3 * (RUN.sides + 1) * 5) assert.ok(new Vector3().fromArray(band.normals, slot).length() > 0.99);
  }
});

void test('the band lies over what it holds all the way round, and folds its own edges in under it', (): void => {
  const across: number = RUN.sides + 1;
  const { close, lift } = FOOTLESS.band;
  for (const plan of [NETS, HOSE]) {
    for (const [index, at] of pointsOf(ankleBand(standInLegs(), 'left', plan, 'band')).entries()) {
      const [row, turn]: readonly [number, number] = [Math.floor(index / across), ((index % across) / RUN.sides) * 360 - 180];
      const under: Vector3 = legPoint(standInLeg(), turn, at.y, plan);
      const over: number = at.clone().sub(under).dot(new Vector3(Math.sin(radians(turn)), 0, Math.cos(radians(turn))));
      const wanted: number = row === 0 || row === 4 ? -close : lift * (row === 2 ? 1.25 : 1);
      assert.ok(Math.abs(over - wanted) < 1e-6, `row ${row} at ${turn}: ${over}`);
    }
  }
});

void test('the cloth under the band and the first row above it are never thinned, so nothing comes through it', (): void => {
  const rows: readonly number[] = [...new Set<number>(heights(legRun(standInLegs(), 'left', footless(HOSE))))];
  const above: number = Math.min(...rows.filter((height: number): boolean => height > FOOTLESS.floor + FOOTLESS.band.high));
  assert.ok(HELD_EDGE.low < FOOTLESS.floor && HELD_EDGE.high > above, `${above}`);
});

void test('the stockings under her greaves end above the plates in a fold that tucks its edge in', (): void => {
  const { top, fold, lift, inside } = UNDER_GREAVES;
  assert.deepEqual([greaveLift(top), greaveLift(top - fold), greaveLift(RUN.ankle)], [inside, lift, lift]);
  assert.ok(HOSE.top > RUN.bare.top && greaveLift(top) < 0);
  assert.equal(HOSE.top, top);
  assert.ok(greaveLift(RUN.ankle) > RUN.tuck.lift);
});
