import type { Scene } from 'three';
import type { Content } from '../../sim/content/types.ts';
import { wornWearables } from '../../sim/wear.ts';
import type { NpcState } from '../../sim/world/types.ts';
import { ACTOR, createActorView, type ActorView } from './actor-view.ts';
import { hasWear, instantiateRig, type CharacterLibrary, type LoadedRig } from './character-loader.ts';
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
  view(id: number): ActorView | null;
  sync(dt: number, npcs: readonly NpcState[], frame: NpcFrame): void;
}

export function createNpcBodies(scene: Scene, library: CharacterLibrary, content: Content, feather: boolean): NpcBodies {
  const entries: Map<number, NpcEntry> = new Map<number, NpcEntry>();

  const npcEntry = (npc: NpcState, fadesIn: boolean): NpcEntry | null => {
    const existing: NpcEntry | undefined = entries.get(npc.id);
    if (existing !== undefined) return existing;
    const rig: LoadedRig | undefined = library.rigs.get(npc.def.rig);
    if (rig === undefined || !hasWear(library, rig.def.frame, wornWearables(content, npc.def.rig, npc.def.wear, null), npc.def.gear)) return null;
    const view: ActorView = createActorView(instantiateRig(rig, library, { tint: npc.def.tint, glow: npc.def.color, ghost: null, feather }, 'together', true), npc.def.scale, npc.facing, ACTOR.friendlyHover);
    view.rig.setGear(npc.def.gear);
    dressRig(content, view.rig, npc.def.wear, null);
    scene.add(view.rig.root);
    const entry: NpcEntry = createNpcEntry(npc, view, fadesIn);
    entries.set(npc.id, entry);
    return entry;
  };

  return {
    prepare: (npc: NpcState): ActorView | null => npcEntry(npc, false)?.view ?? null,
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
