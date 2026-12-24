import { type Euler, type Object3D, Quaternion, Vector3 } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { distance, facingOf } from '../../sim/math.ts';
import { findHero } from '../../sim/world/heroes.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Actor, MonsterState, World } from '../../sim/world/types.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { bodyStep, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
import { bodyJoints, type BodyJoints } from './body-joints.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import type { WakePose } from './wake-pose.ts';

export const HUNTING_GAZE = {
  yaw: 0.75,
  up: 0.32,
  down: 0.25,
  behindFrom: 2.1,
  heroEyes: 1.35,
  headAt: 0.8,
  nearest: 0.6,
  chest: 0.25,
  neck: 0.35,
  head: 0.4,
  rest: 0.002,
} as const;

export interface GazeTurn {
  readonly yaw: number;
  readonly pitch: number;
}

interface GazeJoint {
  readonly bone: Object3D;
  readonly share: number;
  readonly clipped: Quaternion;
}

const AHEAD: GazeTurn = { yaw: 0, pitch: 0 };

function within(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function huntedAt(world: World, monster: MonsterState): ReadonlyVec2 | null {
  if (!monster.alive || !monster.aggro || monster.returning || monster.yielded || monster.spawnTime > 0) return null;
  const { foeId, pos } = monster;
  if (foeId !== null) {
    const foe: Actor | undefined = findHero(world, foeId) ?? world.monsters.find((other: MonsterState): boolean => other.id === foeId);
    if (foe?.alive === true) return foe.pos;
  }
  let nearest: ReadonlyVec2 | null = null;
  for (const hero of world.heroes) if (hero.alive && (nearest === null || distance(pos, hero.pos) < distance(pos, nearest))) nearest = hero.pos;
  return nearest;
}

export function mayGaze(actor: ActorPose): boolean {
  return actor.deadTime <= 0 && actor.beat === null && !actor.busy && actor.knockTime <= 0 && (actor.motion === 'still' || actor.motion === 'stride');
}

export function gazeToward(from: ReadonlyVec2, facing: number, eyes: number, look: ReadonlyVec2): GazeTurn {
  const away: number = distance(from, look);
  if (away < HUNTING_GAZE.nearest) return AHEAD;
  const side: number = angleBetween(facing, facingOf({ x: look.x - from.x, z: look.z - from.z }));
  const seen: number = within((Math.PI - Math.abs(side)) / (Math.PI - HUNTING_GAZE.behindFrom), 0, 1);
  return {
    yaw: within(side, -HUNTING_GAZE.yaw, HUNTING_GAZE.yaw) * seen,
    pitch: within(Math.atan2(eyes - HUNTING_GAZE.heroEyes, away), -HUNTING_GAZE.up, HUNTING_GAZE.down) * seen,
  };
}

function gazeJoints({ chest, neck, head }: Pick<BodyJoints, 'chest' | 'neck' | 'head'>): readonly GazeJoint[] {
  const wanted: readonly (readonly [Object3D | undefined, number])[] = [[chest.at(-1), HUNTING_GAZE.chest], [neck, HUNTING_GAZE.neck], [head, HUNTING_GAZE.head]];
  const whole: number = wanted.reduce((sum: number, [bone, share]: readonly [Object3D | undefined, number]): number => sum + (bone === undefined ? 0 : share), 0);
  return wanted.flatMap(([bone, share]: readonly [Object3D | undefined, number]): GazeJoint[] => (bone === undefined ? [] : [{ bone, share: share / whole, clipped: new Quaternion() }]));
}

export function gazing(view: ActorView): ActorView {
  const { rig } = view;
  const own: BodyJoints = bodyJoints(rig.root, rig.def.flex ?? rig.def.bodyParts);
  if (own.head === undefined) return view;
  const joints: readonly GazeJoint[] = gazeJoints(own);
  const body: Euler = rig.root.rotation;
  const eyes: number = view.height * HUNTING_GAZE.headAt;
  const yaw: Spring = { value: 0, velocity: 0, target: 0 };
  const pitch: Spring = { value: 0, velocity: 0, target: 0 };
  const axis: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let turned: boolean = false;
  let woken: boolean = false;

  const restore = (): void => {
    if (turned) for (const { bone, clipped } of joints) bone.quaternion.copy(clipped);
    turned = false;
  };

  const aim = (dt: number, actor: ActorPose, look: ReadonlyVec2 | null): void => {
    const step: number = bodyStep(dt, actor);
    if (step <= 0) return;
    const wanted: GazeTurn = look === null || woken || !mayGaze(actor) ? AHEAD : gazeToward(actor.pos, body.y, eyes, look);
    springTo(yaw, wanted.yaw);
    springTo(pitch, wanted.pitch);
    stepSpring(yaw, step);
    stepSpring(pitch, step);
  };

  const turn = (): void => {
    const angle: number = Math.hypot(yaw.value, pitch.value);
    if (angle < HUNTING_GAZE.rest) return;
    const heading: number = body.y + yaw.value;
    axis.set(Math.cos(heading) * pitch.value, yaw.value, -Math.sin(heading) * pitch.value).normalize();
    for (const { bone, clipped, share } of joints) {
      clipped.copy(bone.quaternion);
      turnInWorld(bone, axis, angle * share, spare);
    }
    turned = true;
  };

  return {
    ...view,
    wake(pose: WakePose | null): void {
      woken = pose !== null;
      view.wake(pose);
    },
    revive(): void {
      for (const spring of [yaw, pitch]) spring.value = spring.velocity = spring.target = 0;
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      restore();
      view.sync(dt, actor, options);
      aim(dt, actor, options.look ?? null);
      if (options.seen) turn();
    },
  };
}
