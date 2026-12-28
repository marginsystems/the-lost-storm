import { plantedGuard } from './boot-contact.ts';
import { Color } from 'three';
import type { Content, MonsterDef } from '../../sim/content/types.ts';
import { wornWearables } from '../../sim/wear.ts';
import { momentOfEcho } from '../../sim/world/moments.ts';
import type { MomentState, MonsterState, World } from '../../sim/world/types.ts';
import { createActorView, type ActorView } from './actor-view.ts';
import type { ContactShadowPool } from './contact-shadow.ts';
import { bodyBuild, lookOf, PLAIN_BUILD, shapeBody, tintedBy, varies, type BodyBuild, type BodyLook } from './body-build.ts';
import { crustBody } from './body-crust.ts';
import { bearing } from './body-bearing.ts';
import { gathering } from './body-gather.ts';
import { bodyJoints } from './body-joints.ts';
import { leaning } from './body-lean.ts';
import { reeling } from './body-reel.ts';
import { tumbling } from './body-tumble.ts';
import { crowned } from './boss-crest.ts';
import { clothed } from './hanging-cloth.ts';
import { treading } from './heavy-tread.ts';
import { gazing } from './hunting-gaze.ts';
import { guardWeight } from './guard-weight.ts';
import { crumbling } from './loose-bones.ts';
import { litWith } from './inner-light.ts';
import { wornOn } from './character-library.ts';
import { hasWear, instantiateRig, type CharacterLibrary, type LoadedRig, type RigInstance } from './character-loader.ts';
import { createGhostUniforms, type GhostUniforms } from './ghost-material.ts';
import { dressRig } from './hero-gear.ts';
import { sharesLook } from './rest-looks.ts';

export const ECHO = {
  mix: 0.85,
  opacity: 0.78,
} as const;

export interface EchoLook {
  readonly ghost: GhostUniforms;
  readonly from: Color;
  readonly to: Color;
}

export interface MonsterBodyOrder {
  readonly def: MonsterDef;
  readonly facing: number;
  readonly echo?: EchoLook | null;
  readonly partial?: boolean;
  readonly rig?: LoadedRig | undefined;
}

export type MonsterBodyMaker = (order: MonsterBodyOrder) => ActorView | null;

function thinned(ghost: GhostUniforms | null, gone: number): number {
  return ghost !== null && ghost.storm.state.value.x > 0 ? 1 : 1 - gone;
}

export function showBody(view: ActorView, echo: EchoLook | null, amount: number, gone: number = 0): void {
  const body: number = amount * thinned(echo?.ghost ?? null, gone);
  view.rig.setFade(body);
  view.rig.setOpacity(ECHO.opacity * body);
  view.setShadowOpacity((echo === null ? 1 : ECHO.opacity) * amount * (1 - gone));
}

export function fadeEcho(view: ActorView, ghost: GhostUniforms, fade: number): void {
  ghost.dissolve.value = fade;
  view.rig.setOpacity(ECHO.opacity * thinned(ghost, fade));
  view.setShadowOpacity(ECHO.opacity * (1 - fade));
}

export function echoLook(current: World, monster: MonsterState): EchoLook | null {
  const moment: MomentState | null = momentOfEcho(current, monster.id);
  if (moment === null) return null;
  return ghostLook(current, moment.def.tint);
}

export function ghostLook(current: World, tint: string): EchoLook {
  const from: Color = new Color(tint);
  const to: Color = new Color(current.content.moments.hostileTint);
  return { ghost: createGhostUniforms(from, ECHO.mix), from, to };
}

export function createMonsterBodyMaker(library: CharacterLibrary, content: Content, feather: boolean, shadows?: ContactShadowPool): MonsterBodyMaker {
  const made: Map<string, number> = new Map<string, number>();
  const nextBuild = (def: MonsterDef): BodyBuild => {
    const count: number = made.get(def.id) ?? 0;
    made.set(def.id, count + 1);
    return varies(def) ? bodyBuild(count) : PLAIN_BUILD;
  };
  return ({ def, facing, echo = null, partial = false, rig = library.rigs.get(def.rig) }: MonsterBodyOrder): ActorView | null => {
    if (rig === undefined || (!partial && !hasWear(library, rig.def.frame, wornOn(rig, wornWearables(content, def.rig, def.wear, null)), def.gear))) return null;
    const build: BodyBuild = nextBuild(def);
    const look: BodyLook = lookOf(build);
    const instance: RigInstance = instantiateRig(rig, library, { enemy: def, wear: look, tint: echo === null ? tintedBy(def.tint, look) : '#ffffff', glow: echo === null ? def.color : '#ffffff', ghost: echo?.ghost ?? null, feather, inner: litWith(rig.def.innerLight, def.innerColor), coat: rig.def.coat, gloss: rig.def.gloss }, 'together', sharesLook(def, echo !== null));
    shapeBody(bodyJoints(instance.root, rig.def.bodyParts), build);
    const armedBoss: boolean = def.boss !== null && def.gear.length > 0 && rig.privateBody !== true && rig.def.frame === 'man';
    const scale: number = def.scale * build.size;
    const keeper: boolean = armedBoss && def.mantle === 'dial';
    const weight = keeper ? guardWeight(instance.model, scale) : null;
    const drawn: ActorView = createActorView(instance, scale, facing, undefined, undefined, undefined, build.stand, shadows, armedBoss, weight);
    const bare: ActorView = varies(def) ? gazing(drawn) : drawn;
    const animated: ActorView = reeling(leaning(gathering(clothed(varies(def) ? bearing(bare) : bare), def.scale), def.scale), def.scale);
    const whole: ActorView = treading(armedBoss ? plantedGuard(animated, scale, keeper) : animated, def.scale);
    const view: ActorView = echo === null ? tumbling(crumbling(whole)) : whole;
    if (echo === null && def.crust !== null) crustBody(view.rig.root, def.crust, def.color);
    view.rig.setGear(partial ? def.gear.filter((id: string): boolean => library.attachments.has(id)) : def.gear);
    dressRig(content, view.rig, wornOn(rig, def.wear), null, partial ? library : undefined);
    view.rig.setOpacity(ECHO.opacity);
    if (echo !== null) view.setShadowOpacity(ECHO.opacity);
    view.prime();
    return echo === null && def.crest !== undefined ? crowned(view, def.crest, def.scale) : view;
  };
}
