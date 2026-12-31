import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { CaveWallLook } from '../sim/content/cave-walls.ts';
import type { Content, PropDef, ZoneDef } from '../sim/content/types.ts';
import { caveWallLook } from '../src/render/cave-wall-look.ts';
import { must } from '../test/support.ts';
import type { LightReader } from './prop-light.ts';
import { createLightReader, meanLight, standingProps } from './prop-light.ts';

const LEAST: number = 0.02;
const CLOSE: number = 1e-6;
const DARK_ON_PURPOSE: ReadonlyMap<string, string> = new Map<string, string>([
  ['cave_puddle_a', 'water'],
  ['cave_puddle_b', 'water'],
  ['cave_crystal', 'glows from inside'],
  ['cave_crystal_big', 'glows from inside'],
  ['cave_sacks', 'shared with the Hideout'],
  ['cave_sack_open', 'shared with the Hideout'],
]);

const content: Content = loadContent();
const reader: LightReader = createLightReader(content);
const caves: readonly ZoneDef[] = [...content.zones.values()].filter((zone: ZoneDef): boolean => caveWallLook(zone) !== null);
const props: readonly PropDef[] = [...new Set<PropDef>(caves.flatMap((zone: ZoneDef): readonly PropDef[] => standingProps(content, zone)))];

function propOf(id: string): PropDef {
  return must(content.props.get(id), id);
}

void test('what stands in the caves reflects enough light to be seen as a thing and not as a hole', async (): Promise<void> => {
  assert.equal(caves.length, 3);
  assert.ok(props.length > 60);
  const dark: readonly string[] = (await Promise.all(props.map(async (def: PropDef): Promise<string> => (await reader.prop(def)) < LEAST ? def.id : ''))).filter((id: string): boolean => id !== '');
  assert.deepEqual(dark.toSorted(), [...DARK_ON_PURPOSE.keys()].toSorted());
});

void test('no prop that was made brighter outshines the rock wall behind it', async (): Promise<void> => {
  const looks: readonly CaveWallLook[] = caves.flatMap((zone: ZoneDef): CaveWallLook[] => { const look: CaveWallLook | null = caveWallLook(zone); return look === null ? [] : [look]; });
  const wall: number = Math.min(...await Promise.all(looks.map(async (look: CaveWallLook): Promise<number> => (await reader.surface(look.surface)) * look.gain)));
  const brightened: readonly PropDef[] = props.filter((def: PropDef): boolean => def.gain !== undefined);
  assert.ok(brightened.length > 20);
  const loud: readonly string[] = (await Promise.all(brightened.map(async (def: PropDef): Promise<string> => (await reader.prop(def)) > wall ? def.id : ''))).filter((id: string): boolean => id !== '');
  assert.deepEqual(loud, []);
});

void test('the rock faces are open at the back, so they keep their own pictures, which are drawn from both sides', (): void => {
  for (const id of ['cave_rock_face_a', 'cave_rock_face_b']) assert.deepEqual(propOf(id).surfaces, {});
});

void test('a prop is measured by the surface it wears, its tint and its gain', async (): Promise<void> => {
  const slab: PropDef = { ...propOf('cave_slab_pile'), tint: null, gain: 1 };
  const stone: number = await reader.surface('cave_stone');
  assert.ok(Math.abs((await reader.prop(slab)) - stone) < CLOSE);
  assert.ok(Math.abs((await reader.prop({ ...slab, gain: 3 })) - stone * 3) < CLOSE);
  assert.ok((await reader.prop({ ...slab, tint: '#808080' })) < stone / 3);
  assert.equal(await reader.prop({ ...slab, tint: '#000000' }), 0);
});

void test('a prop with no surface is refused instead of passing as neither dark nor bright', (): void => {
  assert.throws((): number => meanLight('empty', []), /empty has no surface/);
  assert.throws((): number => meanLight('flat', [{ area: 0, light: 1 }]), /flat has no surface/);
  assert.throws((): number => meanLight('broken', [{ area: 1, light: Number.NaN }]), /broken has no surface/);
  assert.equal(meanLight('two', [{ area: 1, light: 0.1 }, { area: 3, light: 0.5 }]), 0.4);
});
