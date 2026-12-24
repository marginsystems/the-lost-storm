import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import { must } from '../test/support.ts';
import { ironshodBoots, travellerBoots } from './mage-ankle-boots.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { standInLeg } from './mage-figure-stand-in.ts';
import type { Fitted, Pair } from './mage-heels.ts';
import { RUN, type BareLeg } from './mage-leg-run.ts';
import { bastionBoots, ironHeels } from './mage-plate-heels.ts';
import { hushfootHeels } from './mage-ribbon-heels.ts';
import { forkstepSandals, mistSandals, striderSandals } from './mage-sandals.ts';
import { millrunBoots, mudcakedBoots, stormrunnerBoots, wardenBoots } from './mage-tall-boots.ts';

const LEG: BareLeg = standInLeg();
const PAIRS: Readonly<Record<string, Pair>> = {
  traveller: travellerBoots(LEG), ironshod: ironshodBoots(LEG),
  mudcaked: mudcakedBoots(LEG), warden: wardenBoots(LEG), stormrunner: stormrunnerBoots(LEG), millrun: millrunBoots(LEG),
  iron: ironHeels(LEG), bastion: bastionBoots(LEG),
  strider: striderSandals(LEG), forkstep: forkstepSandals(LEG), mist: mistSandals(LEG),
  hushfoot: hushfootHeels(LEG),
};
const FAMILY: string = 'Mage_Shoe_';
const FIRST: string = 'Mage_Shoe_Traveller';
const HER_OWN: ReadonlySet<string> = new Set<string>(['Bare_Legs', 'Bare_Feet', 'Nails', 'Hose', 'Leggings'].map((name: string): string => `${FAMILY}${name}`));

interface Worn {
  readonly model: string;
  readonly tinted: boolean;
}

function heightsOf(parts: readonly Fitted[]): readonly number[] {
  return parts.flatMap(({ part }: Fitted): readonly number[] => part.positions.filter((_: number, index: number): boolean => index % 3 === 1));
}

function topOf(pair: Pair): number {
  return Math.max(...heightsOf(Object.values(pair).flat()));
}

function wornShoes(): ReadonlyMap<string, Worn> {
  const worn: Map<string, Worn> = new Map<string, Worn>();
  for (const wearable of loadContent().wearables.values()) for (const piece of wearable.pieces) if (piece.startsWith(FAMILY)) worn.set(piece, { model: wearable.model, tinted: wearable.pieceTints?.[piece] !== undefined });
  return worn;
}

void test('every piece of a shoe the game wears is made, every piece made is worn, and all but her skin has a colour', (): void => {
  const worn: ReadonlyMap<string, Worn> = wornShoes();
  const made: readonly string[] = Object.values(PAIRS).flatMap((pair: Pair): readonly string[] => Object.keys(pair));
  assert.equal(new Set<string>(made).size, made.length);
  assert.deepEqual(new Set<string>(worn.keys()), new Set<string>([...made, ...HER_OWN]));
  for (const [piece, { model, tinted }] of worn) {
    assert.equal(tinted, !piece.startsWith(`${FAMILY}Bare_`) && piece !== `${FIRST}_Gold`, piece);
    if (!HER_OWN.has(piece)) assert.equal(model, piece.startsWith(FIRST) ? 'models/wear/mage/default.glb' : 'models/wear/mage/shoes.glb', piece);
  }
});

void test('each piece is one fabric of whole triangles with real light on them', (): void => {
  for (const [name, pair] of Object.entries(PAIRS)) {
    for (const [piece, parts] of Object.entries(pair)) {
      assert.ok(parts.length > 0, piece);
      const { material }: ClothPart = must(parts[0], piece).part;
      for (const { part } of parts) {
        assert.equal(part.material, material, `${piece} mixes fabrics`);
        assert.ok(part.indices.length > 0 && part.indices.length % 3 === 0, piece);
        for (const index of part.indices) assert.ok(index >= 0 && index < part.positions.length / 3, piece);
        for (const value of part.positions) assert.ok(Number.isFinite(value), `${name} ${piece}`);
        for (let index: number = 0; index < part.normals.length; index += 3) assert.ok(Math.abs(new Vector3().fromArray(part.normals, index).length() - 1) < 1e-6, piece);
      }
    }
  }
});

void test('every pair stands on the floor on its heel and on its toes, and nothing goes through the floor', (): void => {
  for (const [name, pair] of Object.entries(PAIRS)) {
    const parts: readonly Fitted[] = Object.values(pair).flat();
    const [heel, foot] = [parts.filter(({ hold }: Fitted): boolean => hold === 'heel'), parts.filter(({ hold }: Fitted): boolean => hold === 'foot')];
    const [under, sole] = [Math.min(...heightsOf(heel)), Math.min(...heightsOf(foot))];
    assert.ok(under > 0 && under < 0.001, `the heel of ${name} ends at ${under}`);
    assert.ok(sole > 0 && sole < 0.0032, `the sole of ${name} ends at ${sole}`);
    assert.ok(Math.min(...heightsOf(parts)) > 0, name);
  }
});

void test('she can choose between low shoes, ankle boots, calf boots and thigh boots', (): void => {
  const tops: readonly (readonly [string, number])[] = Object.entries(PAIRS).map(([name, pair]: [string, Pair]): readonly [string, number] => [name, topOf(pair)]);
  const within = (low: number, high: number): readonly string[] => tops.filter(([, top]: readonly [string, number]): boolean => top >= low && top < high).map(([name]: readonly [string, number]): string => name);
  assert.ok(within(0, 0.26).length >= 4, within(0, 0.26).join(', '));
  assert.ok(within(0.26, RUN.hem).length >= 4, within(0.26, RUN.hem).join(', '));
  assert.ok(within(RUN.hem, 1).length >= 2, within(RUN.hem, 1).join(', '));
  assert.deepEqual(within(0.6, 1), ['warden']);
});

function stiff(piece: string): readonly Fitted[] {
  return Object.values(PAIRS).flatMap((pair: Pair): readonly Fitted[] => pair[piece] ?? []).filter(({ hold }: Fitted): boolean => hold instanceof Vector3);
}

void test('hanging and jutting pieces are held by one spot on the shoe, so they cannot bend like cloth', (): void => {
  for (const [piece, least] of [['Mage_Shoe_Forkstep_Wings', 4], ['Mage_Shoe_Millrun_Brass', 3], ['Mage_Shoe_Bastion_Steel', 2], ['Mage_Shoe_Mudcaked_Sole', 2]] as const) assert.ok(stiff(piece).length >= least, piece);
});
