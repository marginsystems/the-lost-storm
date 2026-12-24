import type { Euler } from 'three';
import type { RigLean } from '../../sim/content/rig-lean.ts';
import { directionOf, type Vec2 } from '../../sim/math.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { Chance } from './actor-clips.ts';
import { bodyStep, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
import { pivotOf, turnAbout } from './turn-about.ts';

export const BODY_LEAN_IN = {
  fullSpeed: 5.5,
  fullTurn: 4.5,
  follow: 0.08,
  ease: 0.12,
  aside: 0.7,
  rise: 0.6,
  swing: { from: 1.1, to: 1.9 },
  bob: { from: 2.2, to: 3.4 },
  tilt: 0.7,
  rest: 0.0005,
} as const;

export interface LeanAim {
  readonly pitch: number;
  readonly roll: number;
}

export interface Drift {
  readonly aside: number;
  readonly along: number;
  readonly up: number;
}

export type Drifting = (time: number) => Drift;

const LEVEL: Drift = { aside: 0, along: 0, up: 0 };

export function leanShare({ deadTime, busy, knockTime, motion }: Pick<ActorPose, 'deadTime' | 'busy' | 'knockTime' | 'motion'>): number {
  return deadTime <= 0 && !busy && knockTime <= 0 && (motion === 'still' || motion === 'stride') ? 1 : 0;
}

export function leanInto(look: RigLean, speed: number, turnRate: number): LeanAim {
  const drive: number = Math.min(1, Math.max(0, speed) / BODY_LEAN_IN.fullSpeed);
  const turning: number = Math.max(-1, Math.min(1, turnRate / BODY_LEAN_IN.fullTurn));
  return { pitch: look.pitch * drive, roll: -look.bank * drive * turning };
}

export function drifting(reach: number, chance: Chance): Drifting {
  const rate = ({ from, to }: { readonly from: number; readonly to: number }): number => from + (to - from) * chance();
  const [asideRate, alongRate, upRate]: readonly [number, number, number] = [rate(BODY_LEAN_IN.swing), rate(BODY_LEAN_IN.swing), rate(BODY_LEAN_IN.bob)];
  const [asideFrom, alongFrom, upFrom]: readonly [number, number, number] = [chance() * Math.PI * 2, chance() * Math.PI * 2, chance() * Math.PI * 2];
  return (time: number): Drift => ({
    aside: Math.sin(time * asideRate + asideFrom) * reach * BODY_LEAN_IN.aside,
    along: Math.sin(time * alongRate + alongFrom) * reach * BODY_LEAN_IN.aside,
    up: Math.sin(time * upRate + upFrom) * reach * BODY_LEAN_IN.rise,
  });
}

export function leaning(view: ActorView, scale: number, chance: Chance = Math.random): ActorView {
  const { rig } = view;
  const { lean: look } = rig.def;
  if (look === undefined) return view;
  const turn: Euler = rig.root.rotation;
  const middle: number = pivotOf(rig.def, scale);
  const driftAt: Drifting | null = look.drift > 0 ? drifting(look.drift, chance) : null;
  const pitch: Spring = { value: 0, velocity: 0, target: 0 };
  const roll: Spring = { value: 0, velocity: 0, target: 0 };
  let heading: number = turn.y;
  let rate: number = 0;
  let hover: number = 0;
  let clock: number = 0;

  const advance = (dt: number, actor: ActorPose, still: boolean): void => {
    const free: number = leanShare(actor);
    const eased = (time: number): number => -Math.expm1(-dt / time);
    rate += (angleBetween(heading, turn.y) / dt - rate) * eased(BODY_LEAN_IN.follow);
    hover += ((still ? 0 : free) - hover) * eased(BODY_LEAN_IN.ease);
    clock += dt;
    const aim: LeanAim = leanInto(look, actor.gait * free, rate);
    springTo(pitch, aim.pitch);
    springTo(roll, aim.roll);
    stepSpring(pitch, dt);
    stepSpring(roll, dt);
  };

  const pose = (): void => {
    const at: Drift = driftAt === null || hover < BODY_LEAN_IN.rest ? LEVEL : driftAt(clock);
    const [aside, along]: readonly [number, number] = [at.aside * hover, at.along * hover];
    const ahead: Vec2 = directionOf(turn.y);
    turnAbout(rig.root, middle, pitch.value + along * BODY_LEAN_IN.tilt, Math.max(-look.bank, Math.min(look.bank, roll.value)) - aside * BODY_LEAN_IN.tilt);
    rig.root.position.x += ahead.z * aside + ahead.x * along;
    rig.root.position.y += at.up * hover;
    rig.root.position.z += ahead.z * along - ahead.x * aside;
  };

  return {
    ...view,
    face(facing: number): void {
      view.face(facing);
      heading = turn.y;
    },
    revive(): void {
      pitch.value = pitch.velocity = roll.value = roll.velocity = rate = hover = 0;
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      view.sync(dt, actor, options);
      const step: number = bodyStep(dt, actor);
      if (step > 0) advance(step, actor, options.reducePhysiqueMotion === true);
      heading = turn.y;
      pose();
    },
  };
}
