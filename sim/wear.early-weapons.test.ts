import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { AttachmentDef, Content, ItemBaseDef, RigDef } from './content/types.ts';
import { pictureSource } from './pictures.ts';
import { heldGear, wornBasesOf } from './wear.ts';

interface WeaponArt {
  readonly item: string;
  readonly attachment: string;
  readonly legacyModel: string;
  readonly laterItem: string;
}

const CONTENT: Content = loadContent();
const WEAPONS: readonly WeaponArt[] = [
  { item: 'bearded_axe', attachment: 'field_bearded_axe', legacyModel: 'hand_axe', laterItem: 'ridgecleaver' },
  { item: 'quarry_maul', attachment: 'field_quarry_maul', legacyModel: 'war_maul', laterItem: 'summit_maul' },
];

void test('early weapon variants select their own held, picture, and ground art and keep the original grip and finish', (): void => {
  for (const art of WEAPONS) {
    const item: ItemBaseDef = must(CONTENT.itemBases.get(art.item), art.item);
    const original: AttachmentDef = must(CONTENT.attachments.get(art.item), art.item);
    const updated: AttachmentDef = must(CONTENT.attachments.get(art.attachment), art.attachment);
    assert.equal(item.visual, updated.id);
    assert.deepEqual(updated, { ...original, id: art.attachment, model: `models/weapons/${art.item}.glb` });
    assert.equal(original.socket, 'hand_r', art.item);
    assert.deepEqual(heldGear(CONTENT, wornBasesOf({ weapon: item.id })), [...CONTENT.player.gear, updated.id]);
    assert.deepEqual(pictureSource(item), { kind: 'held', attachment: updated.id });
    assert.equal(item.ground.model, 'held', art.item);
    for (const hero of CONTENT.player.heroes) {
      const rig: RigDef = must(CONTENT.rigs.get(hero.rig), hero.rig);
      const bone: string = must(rig.sockets[updated.socket], hero.rig).bone;
      if (rig.clipFolder !== '') assert.equal(bone, 'hand_r');
      if (updated.stance !== null) assert.notEqual(rig.clips.stances[updated.stance]?.idle ?? '', '', `${hero.rig} ${updated.stance}`);
    }
  }
});

void test('later weapon aliases and world actors retain their shared models', (): void => {
  for (const { item, legacyModel, laterItem } of WEAPONS) {
    assert.equal(CONTENT.itemBases.get(laterItem)?.visual, item);
    assert.equal(CONTENT.attachments.get(item)?.model, `models/weapons/${legacyModel}.glb`);
  }
  assert.equal(CONTENT.itemBases.get('woodsman_hatchet')?.visual, 'hand_axe');
  assert.equal(CONTENT.attachments.get('hand_axe')?.model, 'models/weapons/hand_axe.glb');
  assert.ok(must(CONTENT.npcs.get('camp_carpenter'), 'Camp Carpenter').gear.includes('carpenter_hammer'));
  assert.equal(CONTENT.attachments.get('carpenter_hammer')?.model, 'models/weapons/carpenter_hammer.glb');
  assert.equal(CONTENT.itemBases.get('iron_maul')?.visual, 'iron_maul');
  assert.equal(CONTENT.attachments.get('iron_maul')?.model, 'models/weapons/war_maul.glb');
  assert.ok(must(CONTENT.monsters.get('bell_ringer'), 'Stopped Bell-Ringer').gear.includes('iron_maul'));
});
