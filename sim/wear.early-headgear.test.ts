import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { CREATOR_BEARD, CREATOR_HAIR, DEFAULT_APPEARANCE } from './appearance.ts';
import type { CreatorFrame } from './appearance.ts';
import { loadContent } from './content/content.ts';
import { heroWears } from './content/item-rules.ts';
import type { Content, ItemBaseDef, WearableDef } from './content/types.ts';
import { pictureSource } from './pictures.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

interface Headwear {
  readonly item: string;
  readonly wearable: string;
  readonly mesh: string;
  readonly coversBeard: boolean;
  readonly retired: boolean;
}

const CONTENT: Content = loadContent();
const FRAMES: readonly CreatorFrame[] = ['man', 'woman'];
const HEADWEAR: readonly Headwear[] = [
  { item: 'penitent_cowl', wearable: 'sackcloth_cowl', mesh: 'Penitent_Cowl', coversBeard: false, retired: true },
  { item: 'wayfarer_hood', wearable: 'leather_hood', mesh: 'Wayfarer_Hood', coversBeard: false, retired: true },
  { item: 'norman_helm', wearable: 'norman_helm', mesh: 'Norman_Helm', coversBeard: true, retired: false },
  { item: 'iron_helm', wearable: 'field_iron_helm', mesh: 'Iron_Helm', coversBeard: false, retired: false },
];

void test('early headwear selects its own mesh for pictures and ground drops while legacy hoods stay retired', (): void => {
  for (const headwear of HEADWEAR) {
    const item: ItemBaseDef = must(CONTENT.itemBases.get(headwear.item), headwear.item);
    const wearable: WearableDef = must(CONTENT.wearables.get(headwear.wearable), headwear.wearable);
    assert.deepEqual(item.wear, [wearable.id], item.id);
    assert.deepEqual(wearable.pieces, [headwear.mesh], item.id);
    assert.deepEqual(wearable.covers, headwear.coversBeard ? ['hair', 'beard'] : ['hair'], item.id);
    assert.equal(heroWears(CONTENT, item), !headwear.retired, item.id);
    if (headwear.retired) assert.equal(item.dropWeight, 0, item.id);
    assert.deepEqual(pictureSource(item), { kind: 'worn', piece: wearable.id }, item.id);
    assert.equal(item.ground.model, 'worn', item.id);
  }
  const marshal = must(CONTENT.monsters.get('crossing_marshal'), 'Crossing Marshal');
  assert.ok(marshal.wear.includes('iron_helm') && !marshal.wear.includes('field_iron_helm'));
});

void test('early headwear hides long hair on both frames and restores the chosen appearance after removal', (): void => {
  for (const frame of FRAMES) {
    const rig: string = `hero_${frame}`;
    const hair = must(CREATOR_HAIR[frame].at(-1), `${frame} long hair`);
    const beardCount: number = frame === 'man' ? CREATOR_BEARD.length : 0;
    for (let beardStyle = 0; beardStyle <= beardCount; beardStyle += 1) {
      const beard = CREATOR_BEARD[beardStyle - 1];
      const base: readonly string[] = heroBase(CONTENT, rig, { ...DEFAULT_APPEARANCE, hairStyle: CREATOR_HAIR[frame].length, beardStyle });
      const bare: readonly string[] = lookOf(CONTENT, rig, base, null).wearables;
      assert.ok(bare.includes(hair.id), rig);
      if (beard !== undefined) assert.ok(bare.includes(beard.id), beard.id);

      for (const headwear of HEADWEAR) {
        const label: string = `${frame} with ${headwear.item}`;
        const worn: readonly string[] = lookOf(CONTENT, rig, base, wornBasesOf({ head: headwear.item })).wearables;
        assert.ok(worn.includes(headwear.wearable) && !worn.includes(hair.id), label);
        if (beard !== undefined) assert.equal(worn.includes(beard.id), !headwear.coversBeard, label);
        assert.deepEqual(lookOf(CONTENT, rig, base, wornBasesOf({})).wearables, bare, label);
      }
    }
  }
});
