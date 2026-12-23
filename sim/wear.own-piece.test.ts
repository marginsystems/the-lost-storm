import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, HeroDef, ItemBaseDef } from './content/types.ts';
import { heroRig } from './hero.ts';
import type { FramedPiece } from './wear.ts';
import { drawnPiece, droppedWear, frameOf, gearFrame, ownPiece, wearKey, wearsOnFrame } from './wear.ts';

const content: Content = loadContent();
const mage: string = heroRig(content, 'woman');
const others: readonly string[] = content.player.heroes.map((hero: HeroDef): string => hero.rig).filter((rig: string): boolean => rig !== mage);
const worn: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base: ItemBaseDef): boolean => base.wear.length > 0);

void test('a hero with a body of her own is drawn from the first piece she puts on, wherever an item has one', (): void => {
  const cut: readonly ItemBaseDef[] = worn.filter((base: ItemBaseDef): boolean => base.wearByRig?.has(mage) === true);
  assert.ok(cut.length > 0);
  for (const base of cut) assert.deepEqual(drawnPiece(content, base, mage), { frame: frameOf(content, mage), piece: base.wearByRig?.get(mage)?.[0] }, base.id);
});

void test('an item with no piece of her own keeps the shared picture', (): void => {
  const base: ItemBaseDef = { ...must(content.itemBases.get('warden_jerkin'), 'warden_jerkin'), wearByRig: new Map<string, readonly string[]>() };
  assert.equal(ownPiece(content, base, mage), null);
  assert.deepEqual(drawnPiece(content, base, mage), { frame: gearFrame(content, mage), piece: 'warden_jerkin' });
});

void test('a hero who wears the shared pieces is still drawn from them, even where an item has a cut for that hero', (): void => {
  assert.ok(others.some((rig: string): boolean => worn.some((base: ItemBaseDef): boolean => base.wearByRig?.has(rig) === true)));
  for (const rig of others) {
    for (const base of worn) {
      assert.equal(ownPiece(content, base, rig), null, base.id);
      assert.deepEqual(drawnPiece(content, base, rig), { frame: gearFrame(content, rig), piece: base.wear[0] }, base.id);
    }
  }
});

void test('a weapon is drawn from no worn piece', (): void => {
  const sword: ItemBaseDef = must(content.itemBases.get('stormsteel_sword'), 'stormsteel_sword');
  for (const rig of [mage, ...others]) assert.equal(drawnPiece(content, sword, rig), null);
});

void test('what a hero needs for drops is every garment that can drop, on a frame its model fits', (): void => {
  const dropped: readonly ItemBaseDef[] = worn.filter((base: ItemBaseDef): boolean => base.dropWeight > 0 && base.ground.model === 'worn');
  assert.ok(dropped.length > 0);
  for (const rig of [mage, ...others]) {
    const drawn: readonly FramedPiece[] = dropped.map((base: ItemBaseDef): FramedPiece => must(drawnPiece(content, base, rig), base.id));
    const keys: Set<string> = new Set<string>(drawn.map((entry: FramedPiece): string => wearKey(entry.frame, entry.piece)));
    assert.deepEqual([...droppedWear(content, rig)].toSorted(), [...keys].toSorted(), rig);
    for (const entry of drawn) assert.ok(wearsOnFrame(must(content.wearables.get(entry.piece), entry.piece), entry.frame), `${entry.piece} on ${entry.frame}`);
  }
});
