import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { footPoint, lastOf, turnAt, type Last } from './mage-foot.ts';
import { footInHeels, HEELS, insideHeels, maidHeels, nurseHeels, officerHeels, PAIRS, stewardHeels } from './mage-heel-styles.ts';
import { SHOE, toplineAt, type Fitted, type Pair } from './mage-heels.ts';
import { mix, steps } from './mage-tailor.ts';

const UNDER_FLOOR: number = 0.0011;
const TOES: number = 0.0705;

function heights({ part }: Fitted): readonly number[] {
  return part.positions.filter((_: number, index: number): boolean => index % 3 === 1);
}

function depths({ part }: Fitted): readonly number[] {
  return part.positions.filter((_: number, index: number): boolean => index % 3 === 2);
}

function partsOf(pair: Pair, piece: string): readonly Fitted[] {
  return must(pair[piece], piece);
}

void test('each uniform has a pair of its own, with something on it that no other pair has', (): void => {
  const pieces: readonly string[] = PAIRS.flatMap((pair: () => Pair): readonly string[] => Object.keys(pair()));
  assert.equal(new Set<string>(pieces).size, pieces.length);
  for (const pair of PAIRS) assert.ok(Object.keys(pair()).length >= 2);
});

void test('no pair sinks into the floor or reaches above her ankle, but for the strap of the officer', (): void => {
  for (const pair of PAIRS) {
    for (const [piece, parts] of Object.entries(pair())) {
      for (const fitted of parts) {
        assert.ok(Math.min(...heights(fitted)) > -UNDER_FLOOR, piece);
        assert.ok(Math.max(...heights(fitted)) < (piece.includes('Officer') ? 0.17 : 0.115), `${piece} reaches ${Math.max(...heights(fitted))}`);
      }
    }
  }
});

void test('every pair is one material a piece, made of whole triangles with real light on them', (): void => {
  for (const pair of PAIRS) {
    for (const [piece, parts] of Object.entries(pair())) {
      assert.equal(new Set<string>(parts.map(({ part }: Fitted): string => part.material)).size, 1, piece);
      for (const { part } of parts) {
        assert.ok(part.indices.length > 0 && part.indices.length % 3 === 0, piece);
        for (const index of part.indices) assert.ok(index >= 0 && index < part.positions.length / 3, piece);
        for (const value of part.positions) assert.ok(Number.isFinite(value), piece);
        for (let index: number = 0; index < part.normals.length; index += 3) assert.ok(Math.abs(Math.hypot(must(part.normals[index], 'x'), must(part.normals[index + 1], 'y'), must(part.normals[index + 2], 'z')) - 1) < 1e-6, piece);
      }
    }
  }
});

void test('the bow, the heart and the bar sit over her toes, the buckle at her ankle', (): void => {
  for (const [pair, piece] of [[maidHeels(), 'Mage_Uniform_Maid_Heels_Bow'], [nurseHeels(), 'Mage_Uniform_Nurse_Heels_Heart'], [stewardHeels(), 'Mage_Uniform_Steward_Heels_Brass']] as const) {
    for (const fitted of partsOf(pair, piece)) assert.ok(Math.min(...depths(fitted)) > TOES - 0.015 && Math.max(...depths(fitted)) > TOES - 0.001, `${piece} starts at ${Math.min(...depths(fitted))}`);
  }
  for (const fitted of partsOf(officerHeels(), 'Mage_Uniform_Officer_Heels_Brass')) assert.ok(Math.min(...heights(fitted)) > 0.12);
});

void test('one bare leg fits inside all four pairs: it ends below the mouth of each and stays under the leather', (): void => {
  const skin: Last = footInHeels(0);
  for (const [name, plan] of Object.entries(HEELS)) {
    const shoe: Last = lastOf(plan.toe, SHOE.lift);
    for (let column: number = 0; column < 36; column += 1) {
      const turn: number = turnAt(column, 36);
      const [mouth, end]: readonly [number, number] = [toplineAt(plan.topline, turn), insideHeels(turn)];
      assert.ok(end > mouth + 0.4, `${name}: her skin ends at ${end}, the mouth is at ${mouth}, turned ${turn}`);
      for (const share of steps(6)) {
        const along: number = mix(mouth, end, share);
        const middle: Vector3 = footPoint(skin, along, 0).lerp(footPoint(skin, along, 180), 0.5);
        const [bare, leather]: readonly [number, number] = [footPoint(skin, along, turn).distanceTo(middle), footPoint(shoe, along, turn).distanceTo(middle)];
        assert.ok(leather > bare + SHOE.lift * 0.25, `${name}: her skin comes through at ${along}, ${turn}`);
      }
    }
  }
});
