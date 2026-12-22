import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { SaveData } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { readLocalSave, SAVE_KEY } from '../backend/local.ts';
import { PLAYED_KEY, readPlayed } from '../launch/played.ts';
import { heroChoice, shownHero } from './hero-choice.ts';
import type { HeroChoice } from './hero-choice.ts';
import { readHeroName } from './hero-name.ts';
import type { LobbyLook } from './lobby-body.ts';
import type { SheetView } from './lobby-screen.ts';
import { lobbyHero } from './lobby-sheet.ts';

export interface PeekedCharacter {
  readonly hero: string;
  readonly look: LobbyLook;
  readonly sheet: SheetView;
}

export function peekCharacter(content: Content, parked: Pick<KeyValueStore, 'read'>, name: string | null, zone: string): PeekedCharacter | null {
  const save: SaveData | null = readLocalSave(content, parked.read(SAVE_KEY))?.save ?? null;
  if (save === null) return null;
  const world: World = createWorld(content, { now: 0, seed: 0, save: { ...save, zone }, opening: true });
  const seen: string = content.zones.get(save.zone)?.name ?? world.zone.name;
  const chosen: string = world.player.hero;
  const heroes: HeroChoice | null = heroChoice(content, { standing: world.player, chosen, entered: true });
  const hero: string = shownHero(heroes, null) ?? chosen;
  const look: LobbyLook = { equipped: world.player.equipped, rig: heroRig(content, hero) };
  return {
    hero,
    look: world.player.appearance === undefined ? look : { ...look, appearance: world.player.appearance },
    sheet: { name: name ?? readHeroName(parked), hero: lobbyHero(content, world.player, seen, readPlayed(parked.read(PLAYED_KEY))), known: true, heroes },
  };
}
