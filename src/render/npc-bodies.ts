import type { Object3D, Scene } from 'three';
import type { Content, NpcDef } from '../../sim/content/types.ts';
import { wornWearables } from '../../sim/wear.ts';
import type { NpcState } from '../../sim/world/types.ts';
import { ACTOR, createActorView, type ActorView } from './actor-view.ts';
import type { ContactShadowPool } from './contact-shadow.ts';
import { hasWear, instantiateRig, type CharacterLibrary, type LoadedRig } from './character-loader.ts';
import { cullCrowdSkins } from './skin-sight.ts';
import { dressRig } from './hero-gear.ts';
import { createNpcEntry, fadeNpc, refreshNpcPose, type NpcEntry } from './npc-view.ts';

export interface NpcFrame {
  readonly sharedStride?: boolean;
  readonly fadesIn: boolean;
  readonly sameZone: boolean;
  readonly hoveredId: number | null;
  readonly floorAt: (x: number, z: number) => number;
  readonly draw: (view: ActorView, x: number, floor: number, z: number) => void;
  readonly seen: (view: ActorView, x: number, floor: number, z: number) => boolean;
}

export interface NpcBodies {
  prepare(npc: NpcState): ActorView | null;
  expect(people: readonly NpcDef[]): Object3D[];
  expectOne(def: NpcDef): Object3D | null;
  view(id: number): ActorView | null;
  sync(dt: number, npcs: readonly NpcState[], frame: NpcFrame): void;
}

export function createNpcBodies(scene: Scene, library: CharacterLibrary, content: Content, feather: boolean, shadows?: ContactShadowPool): NpcBodies {
  const entries: Map<number, NpcEntry> = new Map<number, NpcEntry>();

  const awaited: Map<string, ActorView> = new Map<string, ActorView>();

  const bodyOf = (def: NpcDef, facing: number): ActorView | null => {
    const rig: LoadedRig | undefined = library.rigs.get(def.rig);
    if (rig === undefined || !hasWear(library, rig.def.frame, wornWearables(content, def.rig, def.wear, null), def.gear)) return null;
    const view: ActorView = createActorView(instantiateRig(rig, library, { tint: def.tint, glow: def.color, ghost: null, feather, bystander: true }, 'together', true), def.scale, facing, ACTOR.friendlyHover, undefined, undefined, undefined, shadows);
    view.rig.setGear(def.gear);
    dressRig(content, view.rig, def.wear, null);
    cullCrowdSkins(view.rig.root);
    return view;
  };
  const arriving = (npc: NpcState): ActorView | null => {
    const view: ActorView | undefined = awaited.get(npc.def.id);
    if (view === undefined) return bodyOf(npc.def, npc.facing);
    awaited.delete(npc.def.id);
    view.face(npc.facing);
    return view;
  };

  const hold = (def: NpcDef): Object3D | null => {
    const view: ActorView | null = awaited.get(def.id) ?? bodyOf(def, 0);
    if (view === null) return null;
    awaited.set(def.id, view);
    return view.rig.root;
  };

  const npcEntry = (npc: NpcState, fadesIn: boolean): NpcEntry | null => {
    const existing: NpcEntry | undefined = entries.get(npc.id);
    if (existing !== undefined) return existing;
    const view: ActorView | null = arriving(npc);
    if (view === null) return null;
    scene.add(view.rig.root);
    const entry: NpcEntry = createNpcEntry(npc, view, fadesIn);
    entries.set(npc.id, entry);
    return entry;
  };

  return {
    prepare: (npc: NpcState): ActorView | null => npcEntry(npc, false)?.view ?? null,
    expect(people: readonly NpcDef[]): Object3D[] {
      for (const [id, view] of awaited) {
        if (people.some((def: NpcDef): boolean => def.id === id)) continue;
        view.dispose();
        awaited.delete(id);
      }
      return people.map(hold).filter((body: Object3D | null): body is Object3D => body !== null);
    },
    expectOne: hold,
    view(id: number): ActorView | null {
      return entries.get(id)?.view ?? null;
    },
    sync(dt: number, npcs: readonly NpcState[], { sharedStride = false, fadesIn, sameZone, hoveredId, floorAt, draw, seen }: NpcFrame): void {
      for (const npc of npcs) {
        const entry: NpcEntry | null = npcEntry(npc, fadesIn);
        if (entry === null) continue;
        refreshNpcPose(npc, entry);
        fadeNpc(entry, 1, dt);
        entry.view.setHover(npc.id === hoveredId);
        const floor: number = floorAt(entry.pose.pos.x, entry.pose.pos.z);
        draw(entry.view, entry.pose.pos.x, floor, entry.pose.pos.z);
        entry.view.sync(dt, entry.pose, { sharedStride, rise: 1, floor, turnRate: ACTOR.npcTurnRate, seen: seen(entry.view, entry.pose.pos.x, floor, entry.pose.pos.z) });
      }
      for (const [id, entry] of entries) {
        if (npcs.some((npc: NpcState): boolean => npc.id === id)) continue;
        fadeNpc(entry, 0, dt);
        if (!sameZone || entry.shown === 0 || entry.drawn === 0) {
          entry.view.dispose();
          entries.delete(id);
          continue;
        }
        entry.view.setHover(false);
        const floor: number = floorAt(entry.pose.pos.x, entry.pose.pos.z);
        draw(entry.view, entry.pose.pos.x, floor, entry.pose.pos.z);
        entry.view.sync(dt, entry.pose, { sharedStride, rise: 1, floor, turnRate: ACTOR.npcTurnRate, seen: seen(entry.view, entry.pose.pos.x, floor, entry.pose.pos.z) });
      }
    },
  };
}
