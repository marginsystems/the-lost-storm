import type { Euler } from 'three';
import type { RigGather } from '../../sim/content/rig-gather.ts';
import { GATHER_LIMITS } from '../../sim/content/rig-gather.ts';
import { directionOf, type Vec2 } from '../../sim/math.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { bodyStep, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
import { bodyJoints, struckJoints } from './body-joints.ts';
import { createChestDraw, type ChestDraw, type ChestPull } from './chest-draw.ts';
import { chargeStride, type ChargeStride } from './charge-stride.ts';
import { leaveTread } from './heavy-tread.ts';
import { slamBlade, type SlamBlade } from './slam-blade.ts';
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
  breath: 0.06,
  heldBreath: 0.25,
  gritFrom: 0.35,
  gritBehind: 0.35,
} as const;

export interface GatherPose extends ChestPull {
  readonly tall: number;
  readonly wide: number;
  readonly long: number;
  readonly back: number;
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
    arch: look.arch * amount,
    coil: look.coil * Math.abs(amount),
  };
}

export function trembleAt(windup: number, elapsed: number): number {
  const share: number = smooth((elapsed / windup - BODY_GATHER.trembleFrom) / (1 - BODY_GATHER.trembleFrom));
  return BODY_GATHER.tremble * gatherMost(windup) * share * Math.sin(elapsed * BODY_GATHER.trembleRate);
}

export function strainAt(windup: number, elapsed: number): number {
  const hold: number = windup * BODY_GATHER.downBy;
  const span: number = windup - hold - BODY_GATHER.lead;
  if (span < BODY_GATHER.heldBreath) return 0;
  return BODY_GATHER.breath * Math.sin(Math.PI * smooth((elapsed - hold) / span));
}

export function gathering(view: ActorView, scale: number): ActorView {
  const { rig } = view;
  const { gather: look } = rig.def;
  if (look === undefined) return view;
  const chest: ChestDraw = createChestDraw(struckJoints(rig.root, rig.def.flex, bodyJoints(rig.root, rig.def.bodyParts)));
  let stride: ChargeStride | null | undefined;
  let slam: SlamBlade | null = null;
  const turn: Euler = rig.root.rotation;
  const middle: number = pivotOf(rig.def, scale);
  const amount: Spring = { value: 0, velocity: 0, target: 0 };
  let winding: Windup | null = null;
  let elapsed: number = 0;
  let springing: number = 0;

  const letGo = (): void => {
    slam?.restore();
    slam = null;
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
    const live: Windup | null = options.reducePhysiqueMotion === true ? null : winding;
    const braced: boolean = look.arch > 0 || look.coil > 0;
    const aside: number = live === null || braced ? 0 : trembleAt(live.windup, elapsed) * scale;
    turnAbout(rig.root, middle * at.tall, at.tip, 0);
    rig.root.position.x += ahead.z * aside - ahead.x * at.back;
    rig.root.position.z -= ahead.x * aside + ahead.z * at.back;
    rig.root.scale.x *= at.wide;
    rig.root.scale.y *= at.tall;
    rig.root.scale.z *= at.long;
    if (!options.seen || (at.dip === 0 && at.arch === 0 && at.coil === 0)) return;
    const effort: number = live === null || !braced ? 0 : strainAt(live.windup, elapsed);
    chest.apply(turn.y, effort === 0 ? at : { arch: at.arch * (1 - effort), coil: at.coil * (1 + effort), dip: at.dip + effort });
  };

  return {
    ...view,
    startAction(animation: string, windup: number, recovery: number, coiled?: boolean): boolean {
      slam?.restore();
      const played: boolean = view.startAction(animation, windup, recovery, coiled);
      if (played) slam = coiled === true && rig.clips.actions.get(animation)?.clip.name === 'Sword_Slam_Charged' ? slamBlade(rig, scale) : null;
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
      slam?.restore();
      chest.restore();
      stride?.restore();
      view.sync(dt, actor, options);
      advance(bodyStep(dt, actor), actor, options);
      if (actor.chargeDistance !== undefined && actor.leap !== undefined && options.seen && actor.deadTime <= 0) {
        if (stride === undefined) stride = chargeStride(rig.model, rig.clips.run, rig.clips.gaits);
        stride?.apply(actor.leap, actor.chargeDistance, options.reducePhysiqueMotion === true);
      }
      if (amount.value !== 0) pose(options);
      if (!actor.busy) slam = null;
      slam?.apply(options.floor, actor.leap, bodyStep(dt, actor), options.seen);
    },
  };
}
