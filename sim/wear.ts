import type { Content, HeroDef, ItemBaseDef, ItemSlot, MonsterDef, NpcDef, WearableDef, WearRegion, ZoneDef } from './content/types.ts';
import { slotKeeps, slotLends } from './content/item-rules.ts';
import { ITEM_SLOTS } from './content/types.ts';
import { heroRig } from './hero.ts';
import { MAGE_RIG } from './mage-looks.ts';
import type { HeroAppearance } from './appearance.ts';
import { CREATOR_BEARD, CREATOR_HAIR, plainHero } from './appearance.ts';

export interface WornBase {
  readonly base: string;
}

export type WornBases = Readonly<Record<ItemSlot, WornBase | null>>;

export function wornBasesOf(worn: Readonly<Record<string, string>>): WornBases {
  const pick = (slot: ItemSlot): WornBase | null => {
    const base: string | undefined = worn[slot];
    return base === undefined ? null : { base };
  };
  return { weapon: pick('weapon'), head: pick('head'), chest: pick('chest'), hands: pick('hands'), legs: pick('legs'), feet: pick('feet'), charm: pick('charm') };
}

export interface Look {
  readonly wearables: readonly string[];
  readonly hidden: readonly string[];
  readonly held: readonly string[];
}

export const WEAR_FRAME: string = '{frame}';

export function frameOf(content: Content, rig: string): string {
  return content.rigs.get(rig)?.frame ?? '';
}

export function gearFrame(content: Content, rig: string): string {
  const own: string = content.rigs.get(rig)?.pictureFrame ?? frameOf(content, rig);
  if (own !== '') return own;
  const heroes: readonly HeroDef[] = content.player.heroes;
  const wearer: HeroDef | undefined = heroes.find((hero: HeroDef): boolean => hero.rig === rig);
  const framed: HeroDef[] = heroes.filter((hero: HeroDef): boolean => frameOf(content, hero.rig) !== '');
  const like: HeroDef | undefined = framed.find((hero: HeroDef): boolean => wearer !== undefined && hero.names === wearer.names) ?? framed[0];
  return like === undefined ? '' : frameOf(content, like.rig);
}

export interface FramedPiece {
  readonly frame: string;
  readonly piece: string;
}

export function ownPiece(content: Content, base: ItemBaseDef, rig: string): FramedPiece | null {
  const borrows: boolean = content.rigs.get(rig)?.pictureFrame !== undefined;
  const piece: string | undefined = borrows ? base.wearByRig?.get(rig)?.[0] : undefined;
  return piece === undefined ? null : { frame: frameOf(content, rig), piece };
}

export function drawnPiece(content: Content, base: ItemBaseDef, rig: string): FramedPiece | null {
  const shared: string | undefined = base.wear[0];
  return ownPiece(content, base, rig) ?? (shared === undefined ? null : { frame: gearFrame(content, rig), piece: shared });
}

export function wearKey(frame: string, id: string): string {
  return `${frame}/${id}`;
}

export function droppedWear(content: Content, rig: string): Set<string> {
  const keys: Set<string> = new Set<string>();
  for (const base of content.itemBases.values()) {
    const drawn: FramedPiece | null = base.dropWeight > 0 && base.ground.model === 'worn' ? drawnPiece(content, base, rig) : null;
    if (drawn !== null) keys.add(wearKey(drawn.frame, drawn.piece));
  }
  return keys;
}

export function wearModel(def: Pick<WearableDef, 'model'>, frame: string): string {
  return def.model.replaceAll(WEAR_FRAME, frame);
}

export interface WearLayer {
  readonly model: string;
  readonly pieces: readonly string[];
}

export function wearLayers(def: WearableDef, frame: string): readonly [WearLayer] | readonly [WearLayer, WearLayer] {
  const model: string = wearModel(def, frame);
  const overlay = def.overlay;
  if (overlay?.frame !== frame) return [{ model, pieces: def.pieces }];
  const pieces: readonly string[] = def.pieces.filter((name: string): boolean => !overlay.replaces.includes(name));
  const extra: string = wearModel(overlay, frame);
  if (extra === model) return [{ model, pieces: def.pieces.length === 0 ? [] : [...new Set([...pieces, ...overlay.pieces])] }];
  return [{ model, pieces }, { model: extra, pieces: overlay.pieces }];
}

export function wearsOnFrame(def: WearableDef, frame: string): boolean {
  return def.frames?.includes(frame) ?? true;
}

export function wearFrames(content: Content): string[] {
  return [...new Set<string>([...content.rigs.values()].map((rig): string => rig.frame))].filter((frame: string): boolean => frame !== '');
}

export function baseLayerOf(content: Content, rig: string): readonly string[] {
  const body: string | undefined = content.rigs.get(rig)?.url;
  return body === undefined ? [] : (content.baseLayers.get(body) ?? []);
}

function fittedOver(content: Content, id: string, under: ReadonlySet<string>): string {
  const fits: Readonly<Record<string, string>> = content.wearables.get(id)?.fits ?? {};
  const fit: string | undefined = Object.keys(fits).find((name: string): boolean => under.has(name));
  return fit === undefined ? id : (fits[fit] ?? id);
}

export function wornWearables(content: Content, rig: string, clothes: readonly string[], equipped: WornBases | null): string[] {
  const frame: string = frameOf(content, rig);
  const worn: Map<WearRegion, string> = new Map<WearRegion, string>();
  const put = (id: string): void => {
    const closed: boolean = id === 'traveller_coat' && (rig === 'hero_wight_man' || rig === 'hero_wight_woman');
    const def: WearableDef | undefined = (closed ? content.wearables.get('traveller_coat_closed') : undefined) ?? content.wearables.get(id);
    if (def !== undefined && wearsOnFrame(def, frame)) worn.set(def.region, def.id);
  };
  for (const id of baseLayerOf(content, rig)) put(id);
  for (const id of clothes) put(id);
  if (equipped !== null) {
    const own: string[] = [];
    const kept: string[] = [];
    for (const slot of ITEM_SLOTS) {
      const item = equipped[slot];
      const base: ItemBaseDef | undefined = item === null ? undefined : content.itemBases.get(item.base);
      if (base === undefined) continue;
      for (const id of base.wearByRig?.get(rig) ?? (rig === MAGE_RIG ? [] : base.wear)) {
        const region: WearRegion | undefined = content.wearables.get(id)?.region;
        if (region !== undefined && slotLends(slot, region)) put(id);
        else if (region !== undefined && slotKeeps(slot, region)) kept.push(id);
        else own.push(id);
      }
    }
    for (const id of [...own, ...kept]) put(id);
  }
  const covered: Set<WearRegion> = new Set<WearRegion>([...worn.values()].flatMap((id: string): readonly WearRegion[] => content.wearables.get(id)?.covers ?? []));
  const shown: string[] = [...worn].filter(([region]: [WearRegion, string]): boolean => !covered.has(region)).map(([, id]: [WearRegion, string]): string => id);
  const under: ReadonlySet<string> = new Set<string>(shown.flatMap((id: string): string[] => {
    const fit: string | null | undefined = content.wearables.get(id)?.fit;
    return fit === null || fit === undefined ? [] : [fit];
  }));
  return shown.map((id: string): string => fittedOver(content, id, under));
}

export function hiddenBodyParts(content: Content, wearableIds: readonly string[]): string[] {
  const hidden: Set<string> = new Set<string>();
  for (const id of wearableIds) {
    for (const part of content.wearables.get(id)?.hides ?? []) hidden.add(part);
  }
  return [...hidden];
}

export function heroBase(content: Content, rig: string, appearance?: HeroAppearance): readonly string[] {
  const base: readonly string[] = content.rigs.get(rig)?.base ?? [];
  if (appearance === undefined) return base;
  const frame: string = frameOf(content, rig);
  if (!plainHero(frame)) return base;
  const hair: string | undefined = frame === 'man' ? CREATOR_HAIR.man[appearance.hairStyle - 1]?.id : undefined;
  const beard: string | undefined = frame === 'man' ? CREATOR_BEARD[(appearance.beardStyle ?? 0) - 1]?.id : undefined;
  const styled: readonly string[] = hair === undefined ? base : [...base, hair];
  return beard === undefined ? styled : [...styled, beard];
}

export function lookOf(content: Content, rig: string, base: readonly string[], equipped: WornBases | null): Look {
  const wearables: string[] = wornWearables(content, rig, base, equipped);
  return { wearables, hidden: hiddenBodyParts(content, wearables), held: heldGear(content, equipped) };
}

export interface CharacterNeeds {
  readonly rigs: ReadonlySet<string>;
  readonly wearables: ReadonlySet<string>;
  readonly attachments: ReadonlySet<string>;
}

export function heldGear(content: Content, equipped: WornBases | null): string[] {
  const weapon = equipped?.weapon ?? null;
  const held: string | null = weapon === null ? content.player.unarmedVisual : (content.itemBases.get(weapon.base)?.visual ?? content.player.unarmedVisual);
  return held === null ? [...content.player.gear] : [...content.player.gear, held];
}

export function zoneCharacterNeeds(content: Content, zone: ZoneDef, equipped: WornBases | null, hero: string | null = null, follower: string | null = null, appearance?: HeroAppearance): CharacterNeeds {
  const seen: CharacterNeeds = seenCharacterNeeds(content, zone, equipped, hero, follower, appearance);
  if (equipped === null) return seen;
  const rig: string = heroRig(content, hero);
  const underneath: readonly string[] = wornWearables(content, rig, heroBase(content, rig, appearance), null).map((id: string): string => wearKey(frameOf(content, rig), id));
  return { ...seen, wearables: new Set<string>([...seen.wearables, ...underneath]) };
}

export function seenCharacterNeeds(content: Content, zone: ZoneDef, equipped: WornBases | null, hero: string | null = null, follower: string | null = null, appearance?: HeroAppearance): CharacterNeeds {
  const rig: string = heroRig(content, hero);
  const rigs: Set<string> = new Set<string>([rig]);
  const base: readonly string[] = heroBase(content, rig, appearance);
  const look: Look = lookOf(content, rig, base, equipped);
  const heroFrame: string = frameOf(content, rig);
  const wearables: Set<string> = new Set<string>(look.wearables.map((id: string): string => wearKey(heroFrame, id)));
  const attachments: Set<string> = new Set<string>(look.held);
  const add = (other: string, wear: readonly string[], gear: readonly string[]): void => {
    rigs.add(other);
    for (const id of wornWearables(content, other, wear, null)) wearables.add(wearKey(frameOf(content, other), id));
    for (const id of gear) attachments.add(id);
  };
  const people: string[] = [...zone.npcs.map((placed): string => placed.npc), ...zone.scenes.map((scene): string => scene.npc)];
  if (follower !== null) people.push(follower);
  for (const id of people) {
    const npc: NpcDef | undefined = content.npcs.get(id);
    if (npc !== undefined) add(npc.rig, npc.wear, npc.gear);
  }
  for (const pack of zone.packs) {
    for (const member of pack.members) {
      const monster: MonsterDef | undefined = content.monsters.get(member.monster);
      if (monster !== undefined) add(monster.rig, monster.wear, monster.gear);
    }
  }
  for (const entry of [...(zone.moments?.table ?? []), ...(zone.moments?.first ?? [])]) {
    for (const echo of content.moments.defs.get(entry.moment)?.echoes ?? []) {
      const monster: MonsterDef | undefined = content.monsters.get(echo.monster);
      if (monster === undefined) continue;
      add(echo.look?.rig ?? monster.rig, echo.look?.wear ?? monster.wear, echo.look?.gear ?? monster.gear);
    }
  }
  return { rigs, wearables, attachments };
}
