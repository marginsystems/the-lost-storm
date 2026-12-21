import { echoFooting, type EchoFooting } from './echo-footing.ts';
import { HUNT } from '../../sim/world/minion-pilot.ts';
import { echoLook } from '../shade/appearance.ts';
import type { Scene } from 'three';
import { Color } from 'three';
import type { Content } from '../../sim/content/types.ts';
import { dressCompany, minionRig } from './company-wear.ts';
import type { Look } from '../../sim/wear.ts';
import { heroBase, lookOf } from '../../sim/wear.ts';
import { minionShown } from '../../sim/world/minions.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { ActorPose, ActorView } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { hasWear, instantiateRig } from './character-loader.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms } from './ghost-material.ts';

export const MINION_VIEWS = {
  turnRate: 18,
  rimRest: 1,
  returnGlow: 0.24,
  rimStrike: 1.8,
  rimEase: 10,
} as const;

interface MinionEntry {
  readonly view: ActorView;
  readonly ghost: GhostUniforms;
  readonly minion: MinionState;
  readonly feet: EchoFooting | null;
  recalled: number | null;
  dressed: boolean;
  rim: number;
}

export interface MinionPlace {
  readonly sharedStride?: boolean;
  floorAt(this: void, x: number, z: number): number;
  seen(view: ActorView, x: number, floor: number, z: number): boolean;
  draw(view: ActorView, x: number, floor: number, z: number): void;
}

export interface MinionViews {
  sync(dt: number, world: World, place: MinionPlace): void;
  handle(events: readonly WorldEvent[]): void;
}

export { minionRig };

export function striking(minion: MinionState): boolean {
  return minion.strikeLeft > 0 || (minion.actionLeft ?? 0) > 0;
}

export function minionPose(minion: MinionState): ActorPose {
  return { pos: minion.pos, facing: minion.facing, motion: minion.moving ? 'stride' : 'still', gait: minion.moving ? (minion.strolling === true ? HUNT.stroll : minion.def.speed) : 0, knockTime: 0, busy: striking(minion) && !minion.moving, held: false, beat: null, deadTime: 0 };
}

function startStrike(entry: MinionEntry): void {
  entry.rim = MINION_VIEWS.rimStrike;
  const { attack, def, technique } = entry.minion;
  const animation = technique === undefined ? def.look.strike : attack.animation;
  if (!entry.view.startAction(animation, technique?.windup ?? def.windup, attack.recovery)) {
    entry.view.startAction(def.look.strike, technique?.windup ?? def.windup, attack.recovery);
  }
}

export function createMinionViews(scene: Scene, library: CharacterLibrary, content: Content, feather: boolean): MinionViews {
  const entries: Map<number, MinionEntry> = new Map<number, MinionEntry>();

  const make = (world: World, minion: MinionState): MinionEntry | null => {
    const rig: LoadedRig | undefined = library.rigs.get(minionRig(content, world, minion));
    if (rig === undefined) return null;
    const look: Look = lookOf(content, rig.def.id, heroBase(content, rig.def.id), null);
    if (!hasWear(library, rig.def.frame, look.wearables, [])) return null;
    const identity = echoLook(minion);
    const color: string = identity?.color ?? minion.def.look.color;
    const ghost: GhostUniforms = createGhostUniforms(new Color(color), minion.def.look.mix);
    const view: ActorView = createActorView(instantiateRig(rig, library, { tint: '#ffffff', glow: color, ghost, feather }, 'together'), minion.def.look.scale * (identity?.stature ?? 1), minion.facing, ACTOR.friendlyHover);
    view.rig.setGear([]);
    view.rig.setWear(look.wearables, look.hidden);
    view.prime();
    scene.add(view.rig.root);
    const feet = identity === undefined ? null : echoFooting(view.rig.root, rig.def.bodyParts['feet'] ?? []);
    const entry: MinionEntry = { view, ghost, minion, feet, recalled: null, dressed: identity === undefined, rim: MINION_VIEWS.rimRest };
    entries.set(minion.id, entry);
    if (striking(minion)) startStrike(entry);
    return entry;
  };

  const drop = (id: number, entry: MinionEntry): void => {
    entry.view.dispose();
    entries.delete(id);
  };

  return {
    sync(dt: number, world: World, place: MinionPlace): void {
      const alive: Set<number> = new Set<number>();
      for (const minion of world.minions) {
        alive.add(minion.id);
        const entry: MinionEntry | null = entries.get(minion.id) ?? make(world, minion);
        if (entry === null) continue;
        if (!entry.dressed) entry.dressed = dressCompany(world, minion, library, entry.view.rig);
        const shown: number = minionShown(minion);
        entry.ghost.dissolve.value = 1 - shown;
        entry.rim += (MINION_VIEWS.rimRest - entry.rim) * Math.min(1, dt * MINION_VIEWS.rimEase);
        const arrival: number = minion.recalledAt === null ? 0 : Math.max(0, 1 - (world.time - minion.recalledAt) / MINION_VIEWS.returnGlow);
        entry.ghost.rim.value = entry.rim + arrival;
        entry.view.rig.setOpacity(minion.def.look.opacity * shown);
        entry.view.setShadowOpacity(minion.def.look.opacity * shown);
        const floor: number = place.floorAt(minion.pos.x, minion.pos.z);
        place.draw(entry.view, minion.pos.x, floor, minion.pos.z);
        const seen = place.seen(entry.view, minion.pos.x, floor, minion.pos.z);
        entry.view.sync(dt, minionPose(minion), { striking: striking(minion), sharedStride: place.sharedStride === true && entry.recalled === minion.recalledAt, rise: 1, floor, turnRate: MINION_VIEWS.turnRate, seen });
        if (seen) {
          entry.feet?.place(dt, place.floorAt, entry.recalled !== minion.recalledAt);
          entry.recalled = minion.recalledAt;
        }
      }
      for (const [id, entry] of entries) if (!alive.has(id)) drop(id, entry);
    },
    handle(events: readonly WorldEvent[]): void {
      for (const event of events) {
        if (event.type === 'character_changed') {
          for (const actor of entries.values()) if (actor.minion.companyHome !== undefined) actor.dressed = false;
        }
        const entry: MinionEntry | undefined = event.type === 'minion_strike' ? entries.get(event.minionId) : undefined;
        if (entry !== undefined) startStrike(entry);
      }
    },
  };
}
