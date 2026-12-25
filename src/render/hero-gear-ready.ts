import type { Object3D, Scene } from 'three';
import type { Content } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/wear-types.ts';
import { heldGear, heroBase, lookOf } from '../../sim/wear.ts';
import type { Equipment, PlayerState } from '../../sim/world/types.ts';
import { loadedHeroRig } from './character-library.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import type { HeroDresser } from './dressed-hero.ts';
import { createGearReady, gearLooks, type GearCompiler, type GearReady, type GearTwin } from './gear-ready.ts';
import { heroClothesReady } from './hero-gear.ts';
import { shownLights } from './next-lights.ts';
import { lightingOf } from './warm-up.ts';

export interface HeroGearDeps {
  readonly scene: Scene;
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly hero: () => PlayerState;
  readonly rig: () => RigInstance;
  readonly dressed: HeroDresser;
  readonly compile: GearCompiler;
}

export function heroGearReady({ scene, content, library, hero, rig, dressed, compile }: HeroGearDeps): GearReady {
  const build = (equipped: Equipment): GearTwin | null => {
    const player: PlayerState = hero();
    const loaded: LoadedRig | undefined = loadedHeroRig(content, library, player);
    if (loaded === undefined || !heroClothesReady(content, library, loaded, { ...player, equipped })) return null;
    if (!heldGear(content, equipped).every((id: string): boolean => library.attachments.has(id))) return null;
    return dressed(loaded, player, equipped, 'undrawn');
  };
  const pieces = (equipped: Equipment): readonly string[] => {
    const { id, frame }: RigInstance['def'] = rig().def;
    return gearLooks(library, frame, lookOf(content, id, heroBase(content, id, hero().appearance), equipped));
  };
  return createGearReady(
    {
      slots: ITEM_SLOTS,
      pieces,
      build,
      compile: (root: Object3D, live: () => boolean): Promise<void> => compile(root, rig().root, live),
      lighting: (): string => lightingOf(scene, shownLights(scene)),
    },
    hero().equipped,
  );
}
