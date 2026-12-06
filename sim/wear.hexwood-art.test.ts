import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { MomentEcho } from './content/moment-types.ts';
import type { AttachmentDef, Content, ItemBaseDef } from './content/types.ts';
import { heldGear, wornBasesOf } from './wear.ts';

void test('Hexwood changes its held art while the Grave Hexer and watch post keep the original staff', (): void => {
  const content: Content = loadContent();
  const staff: ItemBaseDef = must(content.itemBases.get('hexwood_staff'), 'Hexwood Staff');
  const original: AttachmentDef = must(content.attachments.get('hex_staff'), 'original Hex Staff');
  const variant: AttachmentDef = must(content.attachments.get('field_hex_staff'), 'field Hex Staff');
  assert.deepEqual(heldGear(content, wornBasesOf({ weapon: staff.id })), [...content.player.gear, variant.id]);
  assert.deepEqual(variant, { ...original, id: 'field_hex_staff', model: 'models/weapons/field_hex_staff.glb' });
  assert.equal(original.model, 'models/weapons/hex_staff.glb');
  const hexer = must(content.monsters.get('grave_hexer'), 'Grave Hexer');
  const watch = must(content.moments.defs.get('watch_post'), 'watch post');
  assert.ok(hexer.gear.includes(original.id) && !hexer.gear.includes(variant.id));
  assert.ok(must(content.factions.get(hexer.faction), hexer.faction).weapons.includes(original.id));
  assert.ok(watch.echoes.some((echo: MomentEcho): boolean => echo.look !== null && echo.look.gear.includes(original.id)));
});
