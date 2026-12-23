import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import type { ItemSlot } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { saveContent } from '../../test/save-support.ts';
import { lightWorn } from './worn-light.ts';

function brightness(slot: ItemSlot, base: string): number {
  const world: World = createWorld(saveContent, { seed: 1, save: null });
  let lit: number = 0;
  const flash = (_x: number, _y: number, _z: number, _color: Color, intensity: number): void => {
    lit = intensity;
  };
  lightWorn({ flash }, null, [{ slot, item: { uid: 1, base, rarity: 'common', level: 1, affixes: [], ledger: null } }], world);
  return lit;
}

void test('a weapon lights the ground far less than a coat, because its own gleam already tells it is new', (): void => {
  const weapon: number = brightness('weapon', 'rusted_blade');
  assert.ok(weapon > 0);
  assert.ok(weapon * 2 < brightness('chest', 'traveller_coat'));
});
