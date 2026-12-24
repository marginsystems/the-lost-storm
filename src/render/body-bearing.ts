import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { Chance } from './actor-clips.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import type { BodyJoints, StruckJoints } from './body-joints.ts';
import { bodyJoints, struckJoints } from './body-joints.ts';
import type { WakePose } from './wake-pose.ts';

type Span = readonly [number, number];

interface BearingTuning {
  readonly chest: Turns;
  readonly head: Turns;
  readonly arms: Turns;
  readonly breath: number;
  readonly breathTime: Span;
  readonly sway: number;
  readonly swayTime: Span;
  readonly gaze: number;
  readonly gazePace: number;
  readonly twitch: number;
  readonly twitchTilt: number;
  readonly twitchHold: Span;
  readonly twitchEvery: Span;
  readonly standing: number;
  readonly striding: number;
  readonly acting: number;
  readonly lying: number;
  readonly rest: number;
}

interface Turns {
  readonly pitch: Span;
  readonly yaw: Span;
  readonly roll: Span;
}

export const BODY_BEARING: BearingTuning = {
  chest: { pitch: [-0.06, 0.13], yaw: [-0.17, 0.17], roll: [-0.09, 0.09] },
  head: { pitch: [-0.12, 0.1], yaw: [-0.24, 0.24], roll: [-0.17, 0.17] },
  arms: { pitch: [-0.2, 0.2], yaw: [-0.08, 0.08], roll: [-0.03, 0.17] },
  breath: 0.03,
  breathTime: [2.3, 3.6],
  sway: 0.045,
  swayTime: [4.2, 7.3],
  gaze: 0.09,
  gazePace: 0.62,
  twitch: 0.3,
  twitchTilt: 0.15,
  twitchHold: [0.12, 0.5],
  twitchEvery: [1.7, 5.6],
  standing: 1,
  striding: 0.55,
  acting: 0.25,
  lying: 0.7,
  rest: 0.004,
};

const ROUND: number = Math.PI * 2;

function within([low, high]: Span, chance: Chance): number {
  return low + (high - low) * chance();
}

function turnsOf({ pitch, yaw, roll }: Turns, chance: Chance): Vector3 {
  return new Vector3(within(pitch, chance), within(yaw, chance), within(roll, chance));
}

interface Borne {
  readonly bone: Object3D;
  readonly set: Vector3;
  readonly beneath: Quaternion;
  readonly intoParent: Quaternion;
}

export interface BodyBearing {
  restore(): void;
  step(dt: number, share: number, moving: boolean): void;
}

export function bearingShare(actor: ActorPose, woken: boolean): number {
  if (woken || actor.deadTime > 0 || actor.beat !== null || actor.held) return 0;
  if (actor.busy) return BODY_BEARING.acting;
  switch (actor.motion) {
    case 'still':
      return BODY_BEARING.standing;
    case 'stride':
      return BODY_BEARING.striding;
    case 'rising':
      return 0;
    case 'knocked':
    case 'pulled':
    case 'dash':
    case 'lunge':
      break;
  }
  return BODY_BEARING.acting;
}

function borne(bone: Object3D, set: Vector3): Borne {
  return { bone, set, beneath: new Quaternion(), intoParent: new Quaternion() };
}

export function createBodyBearing(root: Object3D, { chest, head, arms }: Pick<BodyJoints, 'chest' | 'head' | 'arms'>, handsFull: () => boolean, chance: Chance, ease: number = 1): BodyBearing {
  const posture: Vector3 = turnsOf(BODY_BEARING.chest, chance).divideScalar(Math.max(1, chest.length));
  const torso: readonly Borne[] = chest.map((bone: Object3D): Borne => borne(bone, posture));
  const top: Borne | null = head === undefined ? null : borne(head, turnsOf(BODY_BEARING.head, chance));
  const limbs: readonly Borne[] = arms.map((bone: Object3D): Borne => borne(bone, turnsOf(BODY_BEARING.arms, chance)));
  const all: readonly Borne[] = [...torso, ...(top === null ? [] : [top]), ...limbs];
  const breath: number = ROUND / within(BODY_BEARING.breathTime, chance);
  const sway: number = ROUND / within(BODY_BEARING.swayTime, chance);
  const weight: Spring = { value: 0, velocity: 0, target: 0 };
  const jerkYaw: Spring = { value: 0, velocity: 0, target: 0 };
  const jerkRoll: Spring = { value: 0, velocity: 0, target: 0 };
  const turn: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const spin: Quaternion = new Quaternion();
  let time: number = within(BODY_BEARING.swayTime, chance);
  let untilJerk: number = within(BODY_BEARING.twitchEvery, chance);
  let jerking: boolean = false;
  let learned: boolean = false;
  let applied: boolean = false;

  const learn = (): void => {
    learned = true;
    root.updateWorldMatrix(true, false);
    const facing: Quaternion = root.getWorldQuaternion(new Quaternion());
    const seat: Vector3 = root.getWorldPosition(new Vector3());
    const full: boolean = handsFull();
    for (const part of all) {
      part.bone.updateWorldMatrix(true, false);
      const parent: Object3D | null = part.bone.parent;
      if (parent !== null) parent.getWorldQuaternion(part.intoParent).invert().multiply(facing);
    }
    const back: Quaternion = facing.clone().invert();
    for (const { bone, set } of limbs) {
      if (full) set.set(0, 0, 0);
      else if (bone.getWorldPosition(turn).sub(seat).applyQuaternion(back).x < 0) set.z = -set.z;
    }
  };

  const jerk = (dt: number, still: boolean): void => {
    untilJerk -= dt;
    if (untilJerk <= 0) {
      jerking = !jerking;
      untilJerk = within(jerking ? BODY_BEARING.twitchHold : BODY_BEARING.twitchEvery, chance);
      springTo(jerkYaw, jerking ? (chance() * 2 - 1) * BODY_BEARING.twitch : 0);
      springTo(jerkRoll, jerking ? (chance() * 2 - 1) * BODY_BEARING.twitchTilt : 0);
    }
    if (still) {
      springTo(jerkYaw, 0);
      springTo(jerkRoll, 0);
    }
    stepSpring(jerkYaw, dt);
    stepSpring(jerkRoll, dt);
  };

  const bend = ({ bone, set, beneath, intoParent }: Borne, pitch: number, yaw: number, roll: number): void => {
    beneath.copy(bone.quaternion);
    turn.set(set.x + pitch, set.y + yaw, set.z + roll).multiplyScalar(weight.value * ease);
    const angle: number = turn.length();
    if (angle <= 0) return;
    axis.copy(turn).divideScalar(angle).applyQuaternion(intoParent);
    bone.quaternion.premultiply(spin.setFromAxisAngle(axis, angle));
  };

  return {
    restore(): void {
      if (!applied) return;
      for (const { bone, beneath } of all) bone.quaternion.copy(beneath);
      applied = false;
    },
    step(dt: number, share: number, moving: boolean): void {
      springTo(weight, share);
      stepSpring(weight, dt);
      if (weight.value < BODY_BEARING.rest) return;
      if (!learned) learn();
      if (moving) time += dt;
      jerk(dt, !moving || share < BODY_BEARING.standing);
      const chestful: number = Math.sin(time * breath) * BODY_BEARING.breath;
      const tilt: number = Math.sin(time * sway) * BODY_BEARING.sway;
      const gaze: number = Math.sin(time * sway * BODY_BEARING.gazePace + breath) * BODY_BEARING.gaze;
      const each: number = 1 / Math.max(1, torso.length);
      for (const part of torso) bend(part, chestful * each, tilt * each, tilt * each);
      if (top !== null) bend(top, -chestful, gaze + jerkYaw.value, jerkRoll.value - tilt);
      for (const part of limbs) bend(part, chestful, 0, 0);
      applied = true;
    },
  };
}

export function bearing(view: ActorView, chance: Chance = Math.random): ActorView {
  const { rig } = view;
  const human: BodyJoints = bodyJoints(rig.root, rig.def.bodyParts);
  const joints: StruckJoints = human.chest.length > 0 ? { ...human, lie: 0 } : struckJoints(rig.root, rig.def.flex, human);
  if (rig.def.idleRate <= 0 || joints.chest.length === 0) return view;
  const own: BodyBearing = createBodyBearing(rig.root, joints, (): boolean => (rig.inHands?.() ?? []).length > 0, chance, 1 - (1 - BODY_BEARING.lying) * joints.lie);
  let woken: boolean = false;
  return {
    ...view,
    wake(pose: WakePose | null): void {
      woken = pose !== null;
      view.wake(pose);
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      own.restore();
      view.sync(dt, actor, options);
      if (options.seen) own.step(dt, bearingShare(actor, woken), options.reducePhysiqueMotion !== true);
    },
  };
}
