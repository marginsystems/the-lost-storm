import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import { must } from '../test/support.ts';
import { standIn } from './mage-figure-stand-in.ts';
import { PAIRS } from './mage-heel-styles.ts';
import type { Pair } from './mage-heels.ts';
import { maid } from './mage-maid.ts';
import { nurse } from './mage-nurse.ts';
import { officer } from './mage-officer.ts';
import { steward } from './mage-steward.ts';
import { UNIFORM, type Figure, type Stitched, type Uniform } from './mage-uniforms.ts';

const MODEL: string = 'models/wear/mage/uniforms.glb';
const BARE_LEGS: string = 'Mage_Uniform_Bare_Legs';
const STOCKINGS: string = 'Mage_Uniform_Stockings';
const FRILL: number = 0.032;
const FIGURE: Figure = standIn();
const UNIFORMS: Readonly<Record<string, Uniform>> = { maid: maid(FIGURE), nurse: nurse(FIGURE), steward: steward(FIGURE), officer: officer(FIGURE) };

function each(check: (stitched: Stitched, piece: string) => void): void {
  for (const uniform of Object.values(UNIFORMS)) for (const [piece, parts] of Object.entries(uniform)) for (const stitched of parts) check(stitched, piece);
}

void test('every piece the game wears from the uniforms is made, every piece made is worn, and each has a colour but her own skin', (): void => {
  const worn: Set<string> = new Set<string>();
  for (const wearable of loadContent().wearables.values()) {
    if (wearable.model !== MODEL) continue;
    for (const piece of wearable.pieces) {
      assert.equal(wearable.pieceTints?.[piece] === undefined, piece === BARE_LEGS, piece);
      worn.add(piece);
    }
  }
  const tops: readonly string[] = Object.values(UNIFORMS).flatMap((uniform: Uniform): readonly string[] => Object.keys(uniform));
  const heels: readonly string[] = PAIRS.flatMap((pair: () => Pair): readonly string[] => Object.keys(pair()));
  assert.deepEqual(worn, new Set<string>([...tops, ...heels, BARE_LEGS, STOCKINGS]));
});

void test('a uniform is short: nothing hangs below its hem but a frill', (): void => {
  each(({ part }: Stitched, piece: string): void => {
    for (let index: number = 1; index < part.positions.length; index += 3) assert.ok(must(part.positions[index], 'height') > UNIFORM.hem - FRILL, `${piece} hangs down to ${part.positions[index]}`);
  });
});

void test('a uniform is one fabric per piece, made of whole triangles with real light on them', (): void => {
  each(({ part }: Stitched, piece: string): void => {
    assert.equal(part.material, must(Object.values(UNIFORMS).find((uniform: Uniform): boolean => piece in uniform)?.[piece]?.[0], piece).part.material, `${piece} mixes fabrics`);
    assert.ok(part.indices.length > 0 && part.indices.length % 3 === 0, piece);
    for (const index of part.indices) assert.ok(index >= 0 && index < part.positions.length / 3, piece);
    for (const value of part.positions) assert.ok(Number.isFinite(value), piece);
    for (let index: number = 0; index < part.normals.length; index += 3) assert.ok(Math.abs(Math.hypot(must(part.normals[index], 'x'), must(part.normals[index + 1], 'y'), must(part.normals[index + 2], 'z')) - 1) < 1e-6, piece);
  });
});

void test('hats hang from her head, skirts from her hips and tops from her body', (): void => {
  each(({ part, hold }: Stitched, piece: string): void => {
    const heights: readonly number[] = part.positions.filter((_: number, index: number): boolean => index % 3 === 1);
    if (piece.includes('_Cap')) assert.equal(hold, 'head', piece);
    else assert.notEqual(hold, 'head', piece);
    if (hold === 'skirt') assert.ok(Math.max(...heights) < UNIFORM.waist.high, `${piece} is held by the skirt above her waist`);
    if (hold === 'body') assert.ok(Math.min(...heights) > UNIFORM.waist.low - 0.02, `${piece} is held by the body below her waist`);
  });
});
