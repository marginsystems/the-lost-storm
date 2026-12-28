import type { ReadonlyVec2 } from '../../sim/math.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import type { MonsterState, PlayerState } from '../../sim/world/types.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';
import { easeInOut } from './motion-blend.ts';

const RETURN = {
  near: 0.35,
  radius: 12,
  launch: 0.435,
  reverse: 0.7,
  ramp: 0.19,
  tuck: 0.55,
  rise: 0.21,
  cut: 1.5,
  resume: 0.02,
} as const;

export function rollThreat(hero: PlayerState, foes: readonly MonsterState[], heroes?: readonly PlayerState[]): ReadonlyVec2 | null {
  if (hero.action?.skill.delivery.type !== 'dash') return null;
  let best: MonsterState | null = null;
  let range: number = RETURN.radius;
  for (const foe of foes) {
    if (!foe.alive || !foe.aggro || foe.yielded) continue;
    const d: number = Math.hypot(foe.pos.x - hero.pos.x, foe.pos.z - hero.pos.z);
    if (d > RETURN.radius || d < RETURN.near) continue;
    const boss: boolean = foe.def.boss !== null;
    if (best !== null && ((best.def.boss !== null) === boss ? d >= range : !boss)) continue;
    range = d;
    best = foe;
  }
  if (heroes === undefined || (best !== null && best.def.boss !== null)) return best?.pos ?? null;
  let look: ReadonlyVec2 | null = best?.pos ?? null;
  for (const rival of heroes) {
    if (!rival.alive || rival.party === hero.party) continue;
    const d: number = Math.hypot(rival.pos.x - hero.pos.x, rival.pos.z - hero.pos.z);
    if (d < RETURN.near || d >= range) continue;
    range = d;
    look = rival.pos;
  }
  return look;
}

export interface RollTurn {
  start(duration: number): void;
  advance(yaw: number, actor: ActorPose, options: SyncOptions, dt: number): number | null;
}

function launchTurn(phase: number): number {
  if (phase >= 1) return 1;
  const edge: number = Math.min(phase, 1 - phase);
  const t: number = edge / RETURN.ramp;
  const area: number = t >= 1 ? edge - RETURN.ramp / 2 : RETURN.ramp * t ** 3 * (1 - t / 2);
  const amount: number = area / (1 - RETURN.ramp);
  return phase <= 0.5 ? amount : 1 - amount;
}

export function rollTurn(): RollTurn {
  let dash: number = 0;
  let time: number = 0;
  let from: number = 0;
  let heading: number = 0;
  let exit: number | null = null;
  let focus: ReadonlyVec2 | null = null;
  let lastX: number = 0;
  let lastZ: number = 0;
  return {
    start(duration: number): void {
      dash = duration;
      time = 0;
      exit = null;
      focus = null;
    },
    advance(yaw: number, actor: ActorPose, options: SyncOptions, dt: number): number | null {
      if (dash <= 0) return null;
      if (options.reducePhysiqueMotion === true || actor.knockTime > 0
        || (actor.motion !== 'dash' && actor.motion !== 'still')
        || (time > 0 && Math.hypot(actor.pos.x - lastX, actor.pos.z - lastZ) > RETURN.cut)) {
        dash = 0;
        return null;
      }
      lastX = actor.pos.x;
      lastZ = actor.pos.z;
      if (time === 0) {
        from = yaw;
        heading = from + angleBetween(from, actor.facing);
      }
      time += dt;
      const launch: number = Math.max(RETURN.launch, RETURN.reverse * Math.abs(heading - from) / Math.PI);
      const lead: number = launchTurn(time / (dash * launch));
      const turn: number = dash * Math.max(launch, RETURN.tuck);
      if (time >= turn && actor.busy) focus ??= options.look ?? null;
      if (focus !== null && time <= dash + dt) {
        const x: number = focus.x - lastX;
        const z: number = focus.z - lastZ;
        const base: number = exit ?? heading;
        if (Math.hypot(x, z) >= RETURN.near) exit = base + angleBetween(base, Math.atan2(x, z));
      }
      if (exit === null) {
        if (time >= dash) dash = 0;
        return from + (heading - from) * lead;
      }
      const share: number = easeInOut((time - turn) / (dash - turn + RETURN.rise));
      if (share === 1 && Math.abs(angleBetween(heading, actor.facing)) > RETURN.resume) {
        dash = 0;
        return null;
      }
      return heading + (exit - heading) * share;
    },
  };
}
