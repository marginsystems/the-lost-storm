import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent, RAW_CONTENT } from './content/content.ts';
import { contentProblems, parseContent } from './content/parse.ts';
import { ContentError } from './content/read.ts';
import type { Content, WearableDef } from './content/types.ts';
import { emptyEquipment, generateItem } from './items.ts';
import { createRng } from './rng.ts';
import type { Look } from './wear.ts';
import { baseLayerOf, frameOf, heldGear, heroBase, hiddenBodyParts, lookOf, wearKey, wornBasesOf, wornWearables, zoneCharacterNeeds } from './wear.ts';
import { ITEM_SLOTS } from './content/types.ts';
import type { ItemSlot } from './content/types.ts';
import type { Equipment, ItemInstance } from './world/types.ts';

const content: Content = loadContent();

function item(base: string): ItemInstance {
  return must(generateItem(content, createRng(1), 1, 1, base, 'common'), base);
}

function regions(ids: readonly string[]): string[] {
  return ids.map((id: string): string => must(content.wearables.get(id), id).region);
}

const BASE_LAYER: readonly string[] = ['rag_trousers'];
const UNLAYERED: string = 'skeleton_hero';

function starter(): Equipment {
  const equipped: Equipment = emptyEquipment();
  for (const id of content.player.startingItems) {
    const made: ItemInstance = item(id);
    const slot = must(content.itemBases.get(id), id).slot;
    if (slot !== null) equipped[slot] = made;
  }
  return equipped;
}

void test('with nothing equipped the hero shows only the base layer of the body', (): void => {
  assert.deepEqual(lookOf(content, UNLAYERED, [], emptyEquipment()).wearables, []);
  assert.deepEqual(lookOf(content, UNLAYERED, [], null).wearables, []);
  assert.deepEqual(lookOf(content, UNLAYERED, BASE_LAYER, emptyEquipment()), { wearables: ['rag_trousers'], hidden: [], held: heldGear(content, emptyEquipment()) });
});

void test('the starting items dress the hero in the traveller clothes and the blade', (): void => {
  const look: Look = lookOf(content, UNLAYERED, BASE_LAYER, starter());
  assert.deepEqual([...look.wearables].toSorted(), ['traveller_boots', 'traveller_coat', 'traveller_trousers']);
  assert.deepEqual(look.hidden, []);
  assert.ok(look.held.includes(must(must(content.itemBases.get('rusted_blade'), 'blade').visual, 'blade visual')));
});

void test('the human heroes get their own Traveller coat fit and the wights keep the closed coat', (): void => {
  const open = must(content.wearables.get('traveller_coat'), 'open coat');
  const closed = must(content.wearables.get('traveller_coat_closed'), 'closed coat');
  assert.deepEqual(open.pieces.filter((piece: string): boolean => piece.startsWith('Traveller_')), ['Traveller_Body', 'Traveller_Arms', 'Traveller_Collar_Skin', 'Traveller_Arm_Skin']);
  assert.ok(closed.pieces.includes('Ranger_Body') && closed.pieces.includes('Ranger_Arms'));
  for (const frame of ['man', 'woman']) {
    const wear = wornWearables(content, `hero_${frame}`, [], starter());
    const old = wornWearables(content, `hero_wight_${frame}`, [], starter());
    assert.ok(wear.includes(frame === 'woman' ? 'traveller_cropped_coat' : open.id));
    assert.ok(old.includes(closed.id) && !old.includes(open.id));
  }
});

void test('the woman uses the tailored starter pieces in game and in zone preloads', (): void => {
  const rig: string = 'hero_woman';
  const zone = must(content.zones.get('the_landing'), 'the landing');
  const base: readonly string[] = heroBase(content, rig);
  const equipped: Equipment = starter();
  const coat: string = 'traveller_cropped_coat';
  const shorts: string = 'traveller_shorts';
  const boots: string = 'traveller_cuffed_boots';
  const worn: readonly string[] = lookOf(content, rig, base, equipped).wearables;
  assert.ok(worn.includes(coat) && worn.includes(shorts) && worn.includes(boots) && !worn.includes('traveller_boots'));
  assert.deepEqual(worn, lookOf(content, rig, base, wornBasesOf({ chest: 'traveller_coat', legs: 'traveller_trousers', feet: 'traveller_boots' })).wearables);

  const shirt: Equipment = { ...equipped, chest: item('saltworn_shirt'), feet: null };
  const changed: readonly string[] = lookOf(content, rig, base, shirt).wearables;
  assert.ok(changed.includes('linen_shirt') && changed.includes(shorts) && changed.includes('plain_shoes') && !changed.includes(boots));
  assert.ok(!changed.includes(coat));
  const breeches: readonly string[] = lookOf(content, rig, base, { ...equipped, legs: item('gravedigger_breeches') }).wearables;
  assert.ok(breeches.includes(coat) && breeches.includes('gravedigger_breeches') && breeches.includes('traveller_boots'));
  assert.ok(!breeches.includes(shorts) && !breeches.includes(boots));
  const bare: readonly string[] = lookOf(content, rig, base, emptyEquipment()).wearables;
  assert.ok(bare.includes('undertunic_woman') && bare.includes('braies') && !bare.includes(coat) && !bare.includes(shorts));

  const preload: ReadonlySet<string> = zoneCharacterNeeds(content, zone, equipped, 'woman').wearables;
  assert.ok(preload.has(wearKey('woman', coat)) && preload.has(wearKey('woman', shorts)) && preload.has(wearKey('woman', boots)));
  const changedPreload: ReadonlySet<string> = zoneCharacterNeeds(content, zone, shirt, 'woman').wearables;
  assert.ok(changedPreload.has(wearKey('woman', 'linen_shirt')) && !changedPreload.has(wearKey('woman', coat)));
  assert.ok(changedPreload.has(wearKey('woman', shorts)) && !changedPreload.has(wearKey('woman', boots)));
  const man: ReadonlySet<string> = zoneCharacterNeeds(content, zone, equipped, 'man').wearables;
  assert.ok(man.has(wearKey('man', 'traveller_coat')) && man.has(wearKey('man', 'traveller_trousers')));
  assert.ok(man.has(wearKey('man', 'traveller_boots')) && !man.has(wearKey('woman', boots)));
  assert.ok(!man.has(wearKey('woman', coat)) && !man.has(wearKey('woman', shorts)));
  const wight: readonly string[] = wornWearables(content, 'hero_wight_woman', [], equipped);
  assert.ok(wight.includes('traveller_trousers') && wight.includes('traveller_boots') && !wight.includes(boots));
  assert.ok(wornWearables(content, 'human_woman', ['traveller_coat', 'traveller_trousers'], null).includes('traveller_coat'));
  assert.ok(wornWearables(content, rig, [], wornBasesOf({ chest: 'longsight_coat' })).includes('traveller_coat'));
});

void test('item wear overrides name both a known rig and a wearable for the item slot', (): void => {
  const base = must(content.itemBases.get('traveller_coat'), 'traveller_coat');
  const modified = new Map(content.itemBases);
  modified.set(base.id, { ...base, wearByRig: new Map([['no_rig', ['no_piece']], ['hero_woman', ['traveller_shorts']]]) });
  const problems: readonly string[] = contentProblems({ ...content, itemBases: modified });
  assert.ok(problems.includes('item traveller_coat overrides wear for unknown rig no_rig'));
  assert.ok(problems.includes('item traveller_coat on no_rig wears unknown wearable no_piece'));
  assert.ok(problems.includes('item traveller_coat in slot chest wears traveller_shorts, which covers legs'));
});

void test('taking off each slot in turn shows the base layer there and leaves the rest', (): void => {
  const dressed: Look = lookOf(content, UNLAYERED, BASE_LAYER, starter());
  for (const slot of ITEM_SLOTS) {
    const worn: ItemInstance | null = starter()[slot];
    if (worn === null) continue;
    const bare: Look = lookOf(content, UNLAYERED, BASE_LAYER, { ...starter(), [slot]: null });
    const removed: readonly string[] = must(content.itemBases.get(worn.base), slot).wear;
    for (const id of dressed.wearables) assert.equal(bare.wearables.includes(id), !removed.includes(id), `${slot} ${id}`);
    if (slot === 'legs') assert.ok(bare.wearables.includes('rag_trousers'));
  }
});

void test('every slot filled with a drop shows that drop, and everything removed shows the base layer', (): void => {
  const slots: readonly ItemSlot[] = ITEM_SLOTS;
  for (const slot of slots) {
    for (const base of content.itemBases.values()) {
      if (base.slot !== slot || base.wear.length === 0) continue;
      const look: Look = lookOf(content, UNLAYERED, BASE_LAYER, { ...emptyEquipment(), [slot]: item(base.id) });
      for (const id of base.wear) assert.ok(look.wearables.includes(id), `${slot} ${base.id}`);
    }
  }
  assert.deepEqual(lookOf(content, UNLAYERED, BASE_LAYER, emptyEquipment()).wearables, ['rag_trousers']);
});

void test('an equipped piece replaces the clothes on the same region and leaves the rest', (): void => {
  const equipped: Equipment = { ...emptyEquipment(), chest: item('drowned_leathers') };
  const worn: string[] = wornWearables(content, UNLAYERED, ['dirty_shirt', 'dirty_trousers'], equipped);
  assert.deepEqual(worn.toSorted(), ['dirty_trousers', 'leather_vest']);
  const covered: string[] = regions(worn);
  assert.equal(new Set<string>(covered).size, covered.length);
});

void test('every slot can dress its own region and unequipping brings the clothes back', (): void => {
  const equipped: Equipment = {
    ...emptyEquipment(),
    head: item('wayfarer_hood'),
    chest: item('saltworn_shirt'),
    hands: item('strapped_bracers'),
    legs: item('stalker_leggings'),
    feet: item('strider_boots'),
  };
  const worn: string[] = wornWearables(content, UNLAYERED, BASE_LAYER, equipped);
  assert.deepEqual(worn.toSorted(), ['leather_bracers', 'leather_hood', 'leather_leggings', 'linen_shirt', 'strider_boots']);
  const bare: string[] = wornWearables(content, UNLAYERED, BASE_LAYER, { ...equipped, chest: null, legs: null });
  assert.ok(!bare.includes('linen_shirt') && bare.includes('rag_trousers'));
});

void test('unknown ids are ignored and a weapon wears nothing', (): void => {
  assert.deepEqual(wornWearables(content, UNLAYERED, ['no_such_piece'], null), []);
  assert.deepEqual(wornWearables(content, UNLAYERED, [], { ...emptyEquipment(), weapon: item('rusted_blade') }), []);
  const ghost: ItemInstance = { ...item('rusted_blade'), base: 'gone' };
  assert.deepEqual(wornWearables(content, UNLAYERED, [], { ...emptyEquipment(), chest: ghost }), []);
});

void test('worn pieces name the body parts they hide, each once', (): void => {
  const boots: WearableDef = { ...must(content.wearables.get('leather_boots'), 'leather_boots'), hides: ['feet'] };
  const shoes: WearableDef = { ...must(content.wearables.get('worn_boots'), 'worn_boots'), hides: ['feet'] };
  const vest: WearableDef = { ...must(content.wearables.get('leather_vest'), 'leather_vest'), hides: ['torso', 'arms'] };
  const hiding: Content = { ...content, wearables: new Map<string, WearableDef>([...content.wearables, [boots.id, boots], [shoes.id, shoes], [vest.id, vest]]) };
  assert.deepEqual(hiddenBodyParts(hiding, ['leather_hood']), []);
  assert.deepEqual(hiddenBodyParts(hiding, ['worn_boots', 'leather_boots']), ['feet']);
  assert.deepEqual(hiddenBodyParts(hiding, ['worn_boots', 'leather_boots', 'leather_vest']).toSorted(), ['arms', 'feet', 'torso']);
});

void test('monsters on a body with a frame are dressed from the same pool, and one with no frame wears nothing', (): void => {
  for (const monster of content.monsters.values()) {
    const worn: string[] = wornWearables(content, monster.rig, monster.wear, null);
    for (const id of monster.wear) assert.ok(worn.includes(id), `${monster.id} ${id}`);
    assert.equal(worn.length > 0, frameOf(content, monster.rig) !== '', monster.id);
  }
});

void test('a zone needs the hero, its people and its packs, dressed as they are, and nothing else', (): void => {
  for (const zone of content.zones.values()) {
    const needs = zoneCharacterNeeds(content, zone, emptyEquipment());
    assert.ok(needs.rigs.has(content.player.hero.rig));
    for (const placed of zone.npcs) {
      const npc = must(content.npcs.get(placed.npc), placed.npc);
      assert.ok(needs.rigs.has(npc.rig), zone.id);
      for (const id of npc.wear) assert.ok(needs.wearables.has(wearKey(frameOf(content, npc.rig), id)), `${zone.id} ${id}`);
    }
    for (const member of zone.packs.flatMap((pack) => pack.members)) {
      const monster = must(content.monsters.get(member.monster), member.monster);
      assert.ok(needs.rigs.has(monster.rig), zone.id);
      for (const id of monster.gear) assert.ok(needs.attachments.has(id), `${zone.id} ${id}`);
    }
    for (const placed of zone.npcs) for (const id of must(content.npcs.get(placed.npc), placed.npc).gear) assert.ok(needs.attachments.has(id), `${zone.id} ${id}`);
    for (const id of heldGear(content, emptyEquipment())) assert.ok(needs.attachments.has(id), zone.id);
  }
  const town = [...content.zones.values()].find((zone) => zone.packs.length === 0);
  if (town !== undefined) assert.ok(zoneCharacterNeeds(content, town, null).wearables.size < content.wearables.size);
});

void test('the equipped pieces are needed too', (): void => {
  const zone = must(content.zones.values().next().value, 'a zone');
  const equipped: Equipment = { ...emptyEquipment(), chest: item('drowned_leathers') };
  const needs = zoneCharacterNeeds(content, zone, equipped);
  const hero: string = content.player.hero.rig;
  for (const id of lookOf(content, hero, heroBase(content, content.player.hero.rig), equipped).wearables) assert.ok(needs.wearables.has(wearKey(frameOf(content, hero), id)), id);
});

void test('the hero holds his weapon, or his bare-handed gear without one', (): void => {
  assert.deepEqual(heldGear(content, null), content.player.unarmedVisual === null ? [...content.player.gear] : [...content.player.gear, content.player.unarmedVisual]);
  for (const base of content.itemBases.values()) {
    if (base.visual === null || base.slot !== 'weapon') continue;
    assert.ok(heldGear(content, { ...emptyEquipment(), weapon: item(base.id) }).includes(base.visual), base.id);
  }
});

void test('a zone with a moment field needs the bodies, clothes and gear of its echoes', (): void => {
  const base = must(content.zones.get(content.world.start), 'start zone');
  const def = must(content.moments.defs.get('watch_post'), 'watch_post');
  const zone = { ...base, moments: { combat: true, areas: [{ x: 8, z: 8, radius: 4 }], clearance: { hero: 1, exits: 1, between: 1, safe: 0, waypoint: 0, packs: 0 }, interval: { min: 5, max: 9 }, start: 0, max: 2, table: [{ moment: def.id, weight: 1 }], sure: [], first: [], grace: 0, avoid: [], near: null } };
  const needs = zoneCharacterNeeds(content, zone, null);
  for (const echo of def.echoes) {
    const look = must(echo.look, 'look');
    assert.ok(needs.rigs.has(look.rig), look.rig);
    for (const id of look.wear) assert.ok(needs.wearables.has(wearKey(frameOf(content, look.rig), id)), id);
    for (const id of look.gear) assert.ok(needs.attachments.has(id), id);
  }
});

void test('the hero body brings its own hair, a hood or a helm covers it, and a mask leaves it', (): void => {
  const base: readonly string[] = heroBase(content, content.player.hero.rig);
  assert.deepEqual(regions(base), ['hair']);
  assert.ok(lookOf(content, content.player.hero.rig, base, emptyEquipment()).wearables.includes('hair_short'));
  const hooded: readonly string[] = lookOf(content, content.player.hero.rig, base, { ...emptyEquipment(), head: item('wayfarer_hood') }).wearables;
  assert.ok(hooded.includes('leather_hood') && !hooded.includes('hair_short'));
  const helmed: readonly string[] = lookOf(content, content.player.hero.rig, base, { ...emptyEquipment(), head: item('iron_helm') }).wearables;
  assert.ok(helmed.includes('field_iron_helm') && !helmed.includes('hair_short'));
  const masked: readonly string[] = lookOf(content, content.player.hero.rig, base, { ...emptyEquipment(), head: item('lens_mask') }).wearables;
  assert.ok(masked.includes('lens_mask') && masked.includes('hair_short'));
});

void test('a worn piece that covers a region leaves out whatever else sits there', (): void => {
  const hair: WearableDef = must(content.wearables.get('hair_short'), 'hair_short');
  const helm: WearableDef = must(content.wearables.get('iron_helm'), 'iron_helm');
  assert.deepEqual(helm.covers, ['hair']);
  assert.deepEqual(wornWearables(content, UNLAYERED, [hair.id, helm.id], null), [helm.id]);
  assert.deepEqual(wornWearables(content, UNLAYERED, [helm.id, hair.id], null), [helm.id]);
});

void test('with nothing equipped the hero wears his undertunic and braies, and each garment takes the place of the layer on its region', (): void => {
  const hero: string = content.player.hero.rig;
  assert.deepEqual([...baseLayerOf(content, hero)], ['hair_cropped', 'undertunic', 'braies', 'plain_shoes']);
  const bare: Look = lookOf(content, hero, heroBase(content, content.player.hero.rig), emptyEquipment());
  assert.deepEqual([...bare.wearables].toSorted(), ['braies', 'hair_short', 'plain_shoes', 'undertunic']);
  const dressed: Look = lookOf(content, hero, heroBase(content, content.player.hero.rig), starter());
  assert.ok(!dressed.wearables.includes('undertunic') && !dressed.wearables.includes('braies'));
  const coatOnly: Look = lookOf(content, hero, heroBase(content, content.player.hero.rig), { ...starter(), legs: null });
  assert.ok(coatOnly.wearables.includes('braies') && !coatOnly.wearables.includes('undertunic'));
  const trousersOnly: Look = lookOf(content, hero, heroBase(content, content.player.hero.rig), { ...starter(), chest: null });
  assert.ok(trousersOnly.wearables.includes('undertunic') && !trousersOnly.wearables.includes('braies'));
});

void test('every human body has a base layer for its chest and legs, and a body with none wears nothing extra', (): void => {
  for (const rig of content.rigs.values()) {
    if (rig.frame === '') continue;
    const covered: readonly string[] = regions(baseLayerOf(content, rig.id));
    assert.ok(covered.includes('chest') && covered.includes('legs'), rig.id);
  }
  assert.deepEqual(baseLayerOf(content, UNLAYERED), []);
  assert.deepEqual(baseLayerOf(content, 'no_such_rig'), []);
});

void test('the base layer is never an item, so it cannot be put in the bag, sold or dropped', (): void => {
  const layered: ReadonlySet<string> = new Set<string>([...content.baseLayers.values()].flat());
  for (const base of content.itemBases.values()) for (const id of base.wear) assert.ok(!layered.has(id), `${base.id} wears ${id}`);
});

void test('another player is dressed from base ids alone, the same as from item instances', (): void => {
  const equipped: Equipment = starter();
  const worn: Record<string, string> = { moon: 'ignored' };
  for (const slot of ITEM_SLOTS) {
    const held: ItemInstance | null = equipped[slot];
    if (held !== null) worn[slot] = held.base;
  }
  const rig: string = must(content.player.heroes[0], 'hero').rig;
  assert.deepEqual(lookOf(content, rig, heroBase(content, rig), wornBasesOf(worn)), lookOf(content, rig, heroBase(content, rig), equipped));
  assert.deepEqual(lookOf(content, rig, heroBase(content, rig), wornBasesOf({})), lookOf(content, rig, heroBase(content, rig), emptyEquipment()));
});

void test('a wearable may only cover a wear region and dress its materials in surfaces that exist', (): void => {
  const shipped: readonly unknown[] = Array.isArray(RAW_CONTENT.wearables) ? RAW_CONTENT.wearables : [];
  const piece = { id: 'test_veil', model: 'models/wear/wool_tunic.glb', region: 'head', tint: '#33302c', hides: [] };
  const undressed: Content = parseContent({ ...RAW_CONTENT, wearables: [...shipped, { ...piece, surfaces: { cloth: 'no_such_surface' } }] });
  assert.ok(contentProblems(undressed).some((found: string): boolean => found.includes('wearable test_veil dresses cloth in unknown surface no_such_surface')));
  assert.throws((): Content => parseContent({ ...RAW_CONTENT, wearables: [...shipped, { ...piece, covers: ['tail'] }] }), (error: unknown): boolean => error instanceof ContentError && error.message.includes('covers'));
});

void test('a charm over a coat is drawn in its coat fit, and over a shirt or bare in its own', (): void => {
  const charms: string[] = [...content.itemBases.values()].filter((base): boolean => base.slot === 'charm' && base.wear.length > 0).map((base): string => base.id);
  assert.ok(charms.length > 0);
  for (const rig of content.player.heroes.map((hero): string => hero.rig)) {
    for (const charm of charms) {
      const own: string = must(content.itemBases.get(charm)?.wear[0], charm);
      const fitted: string = must(content.wearables.get(own)?.fits['coat'], own);
      const coat: readonly string[] = lookOf(content, rig, heroBase(content, rig), wornBasesOf({ chest: 'traveller_coat', charm })).wearables;
      const shirt: readonly string[] = lookOf(content, rig, heroBase(content, rig), wornBasesOf({ chest: 'saltworn_shirt', charm })).wearables;
      const bare: readonly string[] = lookOf(content, rig, heroBase(content, rig), wornBasesOf({ charm })).wearables;
      assert.ok(coat.includes(fitted) && !coat.includes(own), `${rig} ${charm} over a coat`);
      assert.ok(shirt.includes(own) && !shirt.includes(fitted), `${rig} ${charm} over a shirt`);
      assert.ok(bare.includes(own), `${rig} ${charm} bare`);
    }
  }
});
