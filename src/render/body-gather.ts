import type { Euler, Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import type { RigGather } from '../../sim/content/rig-gather.ts';
import { GATHER_LIMITS } from '../../sim/content/rig-gather.ts';
import { directionOf, type Vec2 } from '../../sim/math.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { bodyStep, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
import { bodyJoints, struckJoints } from './body-joints.ts';
import { leaveTread } from './heavy-tread.ts';
import type { TurnSpare } from './root-turn.ts';
import { turnInWorld } from './root-turn.ts';
import { pivotOf, turnAbout } from './turn-about.ts';

export const BODY_GATHER = {
  fullWindup: 0.6,
  downBy: 0.6,
  lead: 0.09,
  widen: 0.45,
  spring: 0.6,
  springTime: 0.13,
  long: 1.3,
  thin: 0.4,
  tremble: 0.014,
  trembleFrom: 0.6,
  trembleRate: 108,
  gritFrom: 0.35,
  gritBehind: 0.35,
} as const;

export interface GatherPose {
  readonly tall: number;
  readonly wide: number;
  readonly long: number;
  readonly back: number;
  readonly dip: number;
  readonly tip: number;
}

interface Windup {
  readonly windup: number;
  readonly most: number;
}

function smooth(value: number): number {
  const share: number = Math.min(1, Math.max(0, value));
  return share * share * (3 - 2 * share);
}

export function gatherMost(windup: number): number {
  return Math.min(1, Math.max(0, windup) / BODY_GATHER.fullWindup);
}

export function gatherWanted(windup: number, elapsed: number): number {
  return gatherMost(windup) * smooth(elapsed / (windup * BODY_GATHER.downBy));
}

export function gatherAt(look: RigGather, amount: number, scale: number): GatherPose {
  const low: number = look.crouch * Math.max(0, amount);
  const sprung: number = look.crouch * BODY_GATHER.long * Math.max(0, -amount);
  const across: number = (1 + low * BODY_GATHER.widen) * (1 - sprung * BODY_GATHER.thin);
  return {
    tall: (1 - low) * (1 - sprung * BODY_GATHER.thin),
    wide: across,
    long: across * (1 + sprung),
    back: Math.min(GATHER_LIMITS.back, look.back * scale) * amount,
    dip: look.dip * amount,
    tip: -look.lean * amount,
  };
}

export function trembleAt(windup: number, elapsed: number): number {
  const share: number = smooth((elapsed / windup - BODY_GATHER.trembleFrom) / (1 - BODY_GATHER.trembleFrom));
  return BODY_GATHER.tremble * gatherMost(windup) * share * Math.sin(elapsed * BODY_GATHER.trembleRate);
}

export function gathering(view: ActorView, scale: number): ActorView {
  const { rig } = view;
  const { gather: look } = rig.def;
  if (look === undefined) return view;
  const { head }: { readonly head: Object3D | undefined } = struckJoints(rig.root, rig.def.flex, bodyJoints(rig.root, rig.def.bodyParts));
  const turn: Euler = rig.root.rotation;
  const middle: number = pivotOf(rig.def, scale);
  const amount: Spring = { value: 0, velocity: 0, target: 0 };
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const across: Vector3 = new Vector3();
  const clipped: Quaternion = new Quaternion();
  let bent: boolean = false;
  let winding: Windup | null = null;
  let elapsed: number = 0;
  let springing: number = 0;

  const letGo = (): void => {
    winding = null;
    springing = 0;
    springTo(amount, 0);
  };

  const springOut = (by: Windup, actor: ActorPose, options: SyncOptions): void => {
    winding = null;
    springing = BODY_GATHER.springTime;
    springTo(amount, -BODY_GATHER.spring * by.most);
    if (actor.motion !== 'lunge' || rig.def.lift > 0 || !options.seen || amount.value < BODY_GATHER.gritFrom) return;
    const ahead: Vec2 = directionOf(turn.y);
    const behind: number = BODY_GATHER.gritBehind * view.height;
    leaveTread({ x: actor.pos.x - ahead.x * behind, z: actor.pos.z - ahead.z * behind, dirX: -ahead.x, dirZ: -ahead.z, weight: Math.min(1, amount.value * view.height) });
  };

  const advance = (dt: number, actor: ActorPose, options: SyncOptions): void => {
    if (winding !== null) {
      elapsed += dt;
      if (!actor.busy) letGo();
      else if (actor.motion === 'lunge' || elapsed >= winding.windup - BODY_GATHER.lead) springOut(winding, actor, options);
      else springTo(amount, gatherWanted(winding.windup, elapsed));
    } else if (springing > 0 && actor.motion !== 'lunge') {
      springing -= dt;
      if (springing <= 0) springTo(amount, 0);
    }
    stepSpring(amount, dt);
  };

  const pose = (options: SyncOptions): void => {
    const at: GatherPose = gatherAt(look, amount.value, scale);
    const ahead: Vec2 = directionOf(turn.y);
    const aside: number = winding === null || options.reducePhysiqueMotion === true ? 0 : trembleAt(winding.windup, elapsed) * scale;
    turnAbout(rig.root, middle * at.tall, at.tip, 0);
    rig.root.position.x += ahead.z * aside - ahead.x * at.back;
    rig.root.position.z -= ahead.x * aside + ahead.z * at.back;
    rig.root.scale.x *= at.wide;
    rig.root.scale.y *= at.tall;
    rig.root.scale.z *= at.long;
    if (head === undefined || at.dip === 0 || !options.seen) return;
    clipped.copy(head.quaternion);
    bent = true;
    turnInWorld(head, across.set(ahead.z, 0, -ahead.x), at.dip, spare);
  };

  return {
    ...view,
    startAction(animation: string, windup: number, recovery: number, coiled?: boolean): boolean {
      const played: boolean = view.startAction(animation, windup, recovery, coiled);
      if (windup > BODY_GATHER.lead) {
        winding = { windup, most: gatherMost(windup) };
        elapsed = 0;
        springing = 0;
      } else letGo();
      return played;
    },
    interrupt(): void {
      letGo();
      view.interrupt();
    },
    die(thrown: boolean = false): void {
      letGo();
      view.die(thrown);
    },
    revive(): void {
      letGo();
      amount.value = 0;
      amount.velocity = 0;
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      if (bent) head?.quaternion.copy(clipped);
      bent = false;
      view.sync(dt, actor, options);
      advance(bodyStep(dt, actor), actor, options);
      if (amount.value !== 0) pose(options);
    },
  };
}
