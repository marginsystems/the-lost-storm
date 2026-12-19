import type { NpcState } from '../../sim/world/types.ts';
import type { ActorPose, ActorView } from './actor-view.ts';
import { easedFade } from './eased-fade.ts';

export interface NpcEntry {
  readonly view: ActorView;
  pose: ActorPose;
  hold: string | null;
  shown: number;
  present: number;
  drawn: number;
}

export const NPC_VIEW = {
  fadeRate: 3.4,
  settledWithin: 0.01,
} as const;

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

export function createNpcEntry(npc: NpcState, view: ActorView, fadesIn: boolean): NpcEntry {
  const hold: string | null = holdOf(npc);
  if (hold !== null) holdClip(view, hold, working(npc));
  return { view, hold, pose: npcPose(npc), shown: fadesIn ? 0 : 1, present: 1, drawn: 1 };
}

export function refreshNpcPose(npc: NpcState, entry: NpcEntry): void {
  entry.pose = npcPose(npc);
  entry.present = npc.fade;
  const hold: string | null = holdOf(npc);
  if (entry.hold === hold) return;
  entry.hold = hold;
  holdClip(entry.view, hold, working(npc));
}

export function fadeNpc(entry: NpcEntry, target: 0 | 1, dt: number): void {
  entry.shown += (target - entry.shown) * (1 - Math.exp(-NPC_VIEW.fadeRate * dt));
  if (Math.abs(target - entry.shown) < NPC_VIEW.settledWithin) entry.shown = target;
  const amount: number = entry.shown * easedFade(entry.present);
  if (amount === entry.drawn) return;
  entry.drawn = amount;
  entry.view.rig.setFade(amount);
  entry.view.setShadowOpacity(amount);
}
