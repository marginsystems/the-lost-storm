import type { AnimationClip, Box3, Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { DEGREES_TO_RADIANS, distance, facingOf } from '../../sim/math.ts';
import type { Actor, Motion } from '../../sim/world/types.ts';
import { angleBetween, isTimeHeld, knockTime } from '../../sim/world/movement.ts';
import { easeInOut } from './motion-blend.ts';
import type { Blow } from './body-recoil.ts';
import type { RigInstance } from './character-loader.ts';
import type { Landing } from './fall-dust.ts';
import type { SpinPose } from './spin-view.ts';
import type { WakePose } from './wake-pose.ts';

export interface ActorPose {
  readonly arcLeft?: number;
  readonly arcHalf?: number;
  readonly leap?: number;
  readonly chargeDistance?: number;
  readonly plant?: number;
  readonly stoppingIn?: number;
  readonly nextStep?: ReadonlyVec2;
  readonly flightTime?: number;
  readonly pos: ReadonlyVec2;
  readonly facing: number;
  readonly motion: Motion;
  readonly gait: number;
  readonly knockTime: number;
  readonly recoilBearing?: number;
  readonly busy: boolean;
  readonly held: boolean;
  readonly tempo?: number;
  readonly beat: number | null;
  readonly deadTime: number;
}

export function poseOf(actor: Actor, beat: number | null): ActorPose {
  const action = actor.action;
  const travel: number = action?.phase === 'windup' && action.travelSpeed > 0 && action.skill.leap !== null ? Math.min(action.windup, action.skill.leap.airTime) : 0;
  const nextStep: ReadonlyVec2 | undefined = actor.kind === 'player' && actor.intent.type === 'move' ? actor.path[0] : undefined;
  const goal: ReadonlyVec2 | undefined = actor.path.length === 1 ? nextStep : undefined;
  const press = actor.action?.skill.press;
  const swinging: boolean = actor.kind === 'player' && actor.action !== null && actor.motion === 'knocked';
  const stride: ReadonlyVec2 | null = actor.kind === 'player' && actor.motion === 'stride' && press?.type === 'channel' && press.strafe === true ? actor.walked : null;
  return {
    ...(action?.skill.delivery.type === 'arc' ? { arcHalf: action.skill.delivery.arcDegrees * DEGREES_TO_RADIANS / 2, arcLeft: action.phase === 'windup' ? Math.max(0, action.timeLeft) : 0 } : {}),
    ...(travel > 0 && action !== null ? { leap: 1 - action.timeLeft / travel } : {}),
    ...(travel > 0 && action?.skill.leap?.lane === true ? { chargeDistance: action.travelSpeed * travel } : {}),
    ...(nextStep !== undefined ? { nextStep } : {}),
    ...(goal !== undefined && actor.gait > 0 ? { stoppingIn: distance(actor.pos, goal) / actor.gait } : {}),
    ...(press?.type === 'travel' && actor.alive && actor.action?.skill.vfx.style === 'firebird' ? { flightTime: actor.action.elapsed } : {}),
    pos: actor.pos,
    facing: stride === null || (stride.x === 0 && stride.z === 0) ? actor.facing : facingOf(stride),
    motion: swinging ? 'still' : actor.motion,
    ...(actor.kind === 'player' && actor.motion === 'knocked' && !swinging && (actor.knock.x !== 0 || actor.knock.z !== 0)
      ? { recoilBearing: Math.atan2(-actor.knock.x, -actor.knock.z) } : {}),
    gait: actor.gait,
    knockTime: swinging ? 0 : knockTime(actor),
    busy: actor.action !== null && stride === null,
    held: isTimeHeld(actor),
    tempo: actor.tempo,
    beat,
    deadTime: actor.deadTime,
  };
}

const TRACKING_MARGIN: number = 0.25;

export function sweepBearing(actor: ActorPose, look: SyncOptions['look'], yaw: number): number {
  if (look === null || look === undefined || actor.arcHalf === undefined || actor.arcHalf <= 0) return 0;
  const x: number = look.x - actor.pos.x;
  const z: number = look.z - actor.pos.z;
  if (x === 0 && z === 0) return 0;
  const bearing: number = Math.atan2(x, z);
  const inset: number = 1 - Math.abs(angleBetween(actor.facing, bearing)) / actor.arcHalf;
  return inset <= 0 ? 0 : angleBetween(yaw, bearing) * easeInOut(inset / TRACKING_MARGIN);
}

export function bodyStep(dt: number, { deadTime, held, tempo = 1 }: Pick<ActorPose, 'deadTime' | 'held' | 'tempo'>): number {
  if (deadTime > 0) return dt;
  return held ? 0 : dt * Math.min(1, Math.max(0, tempo));
}

export interface SyncOptions {
  readonly swordRange?: number;
  readonly sharedStride?: boolean;
  readonly monsterTurn?: boolean;
  readonly striking?: boolean;
  readonly look?: ReadonlyVec2 | null;
  readonly rise: number;
  readonly floor: number;
  readonly turnRate: number;
  readonly seen: boolean;
  readonly wallDt?: number;
  readonly runningLean?: boolean;
  readonly sink?: number;
  readonly reducePhysiqueMotion?: boolean;
}

export interface ActorView {
  readonly rig: RigInstance;
  readonly height: number;
  readonly headRise: (dt: number) => number;
  sync(dt: number, actor: ActorPose, options: SyncOptions): void;
  setShadowOpacity(amount: number): void;
  startAction(animation: string, windup: number, recovery: number, coiled?: boolean): boolean;
  gesture(clip: AnimationClip | null, hold: AnimationClip | null, armed: boolean): void;
  interrupt(): void;
  hit(color: Color, strength: number, stagger: boolean, blow?: Blow | null): void;
  startle(from: Blow): void;
  glance(span: number): void;
  flinch(span: number): void;
  die(thrown?: boolean): void;
  landed(): Landing | null;
  atRest(): boolean;
  standDown(): void;
  revive(): void;
  detach(): void;
  wake(pose: WakePose | null): void;
  setHover(hovered: boolean): void;
  face(facing: number): void;
  spin(pose: SpinPose): void;
  bounds(out: Box3): void;
  prime(): void;
  dispose(): void;
}
