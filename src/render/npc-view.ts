import type { NpcState } from '../../sim/world/types.ts';
import type { ActorPose, ActorView } from './actor-view.ts';

export interface NpcEntry {
  readonly view: ActorView;
  pose: ActorPose;
  hold: string | null;
  shown: number;
  fade: number;
}

function npcPose(npc: NpcState): ActorPose {
  return { pos: npc.pos, facing: npc.facing, motion: npc.motion, gait: npc.gait, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
}

function holdOf(npc: NpcState): string | null {
  return npc.routine?.action ?? npc.routine?.def.idle ?? null;
}

function holdClip(view: ActorView, hold: string | null, armed: boolean): void {
  view.gesture(null, hold === null ? null : view.rig.clips.actions.get(hold)?.clip ?? null, armed);
}

function working(npc: NpcState): boolean {
  return (npc.routine?.action ?? null) !== null;
}

export function createNpcEntry(npc: NpcState, view: ActorView, arriving: boolean): NpcEntry {
  const hold: string | null = holdOf(npc);
  if (hold !== null) holdClip(view, hold, working(npc));
  return { view, hold, pose: npcPose(npc), shown: arriving ? 0 : 1, fade: 1 };
}

export function refreshNpcPose(npc: NpcState, entry: NpcEntry): void {
  entry.pose = npcPose(npc);
  const hold: string | null = holdOf(npc);
  if (entry.hold === hold) return;
  entry.hold = hold;
  holdClip(entry.view, hold, working(npc));
}
