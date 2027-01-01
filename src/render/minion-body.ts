import { Color } from 'three';
import type { Content } from '../../sim/content/types.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { Look } from '../../sim/wear.ts';
import { heroBase, lookOf } from '../../sim/wear.ts';
import { echoLook } from '../shade/appearance.ts';
import type { ActorView } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { ContactShadowPool } from './contact-shadow.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { hasWear, instantiateRig } from './character-loader.ts';
import { dressCompany, minionRig } from './company-wear.ts';
import { echoFooting, type EchoFooting } from './echo-footing.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms } from './ghost-material.ts';

export type MinionFigure = Pick<MinionState, 'def' | 'ownerId' | 'companyHome' | 'member' | 'facing' | 'weaponBase'>;

export interface MinionBody {
  readonly view: ActorView;
  readonly ghost: GhostUniforms;
  readonly feet: EchoFooting | null;
  dressed: boolean;
}

export type MinionBodyMaker = (world: World, figure: MinionFigure) => MinionBody | null;

export function createMinionBodyMaker(library: CharacterLibrary, content: Content, feather: boolean, shadows?: ContactShadowPool): MinionBodyMaker {
  return (world: World, figure: MinionFigure): MinionBody | null => {
    const rig: LoadedRig | undefined = library.rigs.get(minionRig(content, world, figure));
    if (rig === undefined) return null;
    const look: Look = lookOf(content, rig.def.id, heroBase(content, rig.def.id), null);
    if (!hasWear(library, rig.def.frame, look.wearables, [])) return null;
    const identity = echoLook(figure);
    const color: string = identity?.color ?? figure.def.look.color;
    const ghost: GhostUniforms = createGhostUniforms(new Color(color), figure.def.look.mix);
    const view: ActorView = createActorView(instantiateRig(rig, library, { tint: '#ffffff', glow: color, ghost, feather, bystander: true }, 'together'), figure.def.look.scale * (identity?.stature ?? 1), figure.facing, ACTOR.friendlyHover, undefined, undefined, undefined, shadows);
    const dressed: boolean = identity !== undefined && dressCompany(world, figure, library, view.rig);
    if (!dressed) {
      view.rig.setGear([]);
      view.rig.setWear(look.wearables, look.hidden);
    }
    view.prime();
    const feet: EchoFooting | null = identity === undefined ? null : echoFooting(view.rig.root, rig.def.bodyParts['feet'] ?? []);
    return { view, ghost, feet, dressed: dressed || identity === undefined };
  };
}
