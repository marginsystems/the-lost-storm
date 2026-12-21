import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../../sim/content/content.ts';
import type { RarityDef } from '../../../sim/content/types.ts';
import { createPlates } from './plate.ts';
import type { PlateBake, Plates, PlateTarget } from './plate.ts';

const RARITIES: readonly RarityDef[] = loadContent().rarities;

interface FakeCell extends PlateTarget {
  readonly values: Map<string, string>;
}

function cell(): FakeCell {
  const values: Map<string, string> = new Map<string, string>();
  return {
    values,
    style: {
      getPropertyValue: (name: string): string => values.get(name) ?? '',
      setProperty: (name: string, value: string | null): void => {
        values.set(name, value ?? '');
      },
    },
  };
}

function rarityAt(index: number): RarityDef {
  const rarity: RarityDef | undefined = RARITIES[index];
  assert.ok(rarity !== undefined);
  return rarity;
}

function counted(answer: (count: number) => string | null): { readonly bakes: string[]; readonly bake: PlateBake } {
  const bakes: string[] = [];
  return {
    bakes,
    bake: (source: string): Promise<string | null> => {
      bakes.push(source);
      return Promise.resolve(answer(bakes.length));
    },
  };
}

void test('a cell shows the painted plate at once and the baked one when it is ready', async (): Promise<void> => {
  const plates: Plates = createPlates(counted((count: number): string => `blob:${count}`).bake);
  const target: FakeCell = cell();
  plates.set(target, rarityAt(0));
  assert.ok((target.values.get('--plate') ?? '').startsWith('url("data:image/svg+xml,'));
  await plates.warm([rarityAt(0)]);
  assert.equal(target.values.get('--plate'), 'url("blob:1")');
  assert.equal(target.values.get('--plate-cover'), 'url("blob:2")');
  assert.equal(target.values.get('--rarity'), rarityAt(0).color);
});

void test('a cell laid after the bake gets the baked plate straight away, and nothing is baked twice', async (): Promise<void> => {
  const { bake, bakes } = counted((count: number): string => `blob:${count}`);
  const plates: Plates = createPlates(bake);
  await plates.warm(RARITIES);
  const made: number = bakes.length;
  assert.equal(made, new Set<string>(RARITIES.map((rarity: RarityDef): string => plates.images(rarity).backdrop)).size * 2);
  const target: FakeCell = cell();
  plates.set(target, rarityAt(1));
  assert.ok((target.values.get('--plate') ?? '').startsWith('url("blob:'));
  await plates.warm(RARITIES);
  assert.equal(bakes.length, made);
});

void test('a cell that took another item while its first plate was baking keeps the newer plate', async (): Promise<void> => {
  const plates: Plates = createPlates(counted((count: number): string => `blob:${count}`).bake);
  const target: FakeCell = cell();
  plates.set(target, rarityAt(0));
  plates.set(target, rarityAt(1));
  await plates.warm([rarityAt(0), rarityAt(1)]);
  assert.equal(target.values.get('--plate'), plates.images(rarityAt(1)).backdrop);
  assert.equal(target.values.get('--plate-cover'), plates.images(rarityAt(1)).cover);
});

void test('a browser that cannot bake keeps the painted plates and is asked only once', async (): Promise<void> => {
  const { bake, bakes } = counted((): null => null);
  const plates: Plates = createPlates(bake);
  const target: FakeCell = cell();
  plates.set(target, rarityAt(0));
  await plates.warm([rarityAt(0)]);
  plates.set(target, rarityAt(0));
  await plates.warm([rarityAt(0)]);
  assert.ok((target.values.get('--plate') ?? '').startsWith('url("data:image/svg+xml,'));
  assert.equal(bakes.length, 1);
});
