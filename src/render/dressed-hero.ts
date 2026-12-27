import { plainHero } from '../../sim/appearance.ts';
import type { Content } from '../../sim/content/types.ts';
import { heroOf } from '../../sim/hero.ts';
import { heroBase } from '../../sim/wear.ts';
import type { Equipment, PlayerState } from '../../sim/world/types.ts';
import type { CharacterLibrary, LoadedRig, RigInstance, RigShadows } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { dressRig, holdEquipped } from './hero-gear.ts';

export type HeroDresser = (loaded: LoadedRig, hero: PlayerState, equipped: Equipment, shadows: RigShadows) => RigInstance;

export function createHeroDresser(content: Content, library: CharacterLibrary, feather: boolean): HeroDresser {
  return (loaded: LoadedRig, hero: PlayerState, equipped: Equipment, shadows: RigShadows): RigInstance => {
    const plain: boolean = plainHero(heroOf(content, hero.hero).id);
    const rig: RigInstance = instantiateRig(loaded, library, { hero: content, tint: content.player.tint, glow: content.player.color, ghost: null, feather, secondaryMotion: plain, ...(hero.appearance === undefined ? {} : { appearance: hero.appearance }) }, shadows);
    holdEquipped(content, rig, equipped);
    dressRig(content, rig, heroBase(content, loaded.def.id, hero.appearance), equipped);
    return rig;
  };
}
