import type { Color, Euler } from 'three';
import type { RigReel } from '../../sim/content/rig-reel.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { bodyStep, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
import type { Blow } from './body-recoil.ts';
import { pivotOf, turnAbout } from './turn-about.ts';

export const BODY_REEL = {
  hold: 0.1,
  kick: 9,
  weakest: 0.6,
  widen: 0.4,
  drop: 0.5,
  rest: 0.002,
} as const;

export interface ReelTurn {
  readonly pitch: number;
  readonly roll: number;
}

export function reelTip(look: RigReel, strength: number): number {
  return look.tip * (BODY_REEL.weakest + (1 - BODY_REEL.weakest) * Math.min(1, strength));
}

export function reelTurn(toward: ReadonlyVec2, yaw: number): ReelTurn {
  const [sin, cos]: readonly [number, number] = [Math.sin(yaw), Math.cos(yaw)];
  return { pitch: toward.x * sin + toward.z * cos, roll: toward.z * sin - toward.x * cos };
}

export function standOn({ long, wide }: Pick<RigReel, 'long' | 'wide'>, { pitch, roll }: ReelTurn): number {
  return Math.hypot(long * Math.sin(pitch), wide * Math.sin(roll) * Math.cos(pitch));
}

function push(spring: Spring, target: number): void {
  springTo(spring, target);
  spring.velocity += target * BODY_REEL.kick;
}

export function reeling(view: ActorView, scale: number): ActorView {
  const { rig } = view;
  const { reel: look } = rig.def;
  if (look === undefined) return view;
  const turn: Euler = rig.root.rotation;
  const middle: number = pivotOf(rig.def, scale);
  const flies: boolean = rig.def.lift > 0;
  const tipX: Spring = { value: 0, velocity: 0, target: 0 };
  const tipZ: Spring = { value: 0, velocity: 0, target: 0 };
  const sag: Spring = { value: 0, velocity: 0, target: 0 };
  const springs: readonly Spring[] = [tipX, tipZ, sag];
  let holding: number = 0;

  const letGo = (): void => {
    holding = 0;
    for (const spring of springs) springTo(spring, 0);
  };

  const stagger = (blow: Blow | null): void => {
    holding = BODY_REEL.hold;
    push(sag, 1);
    if (blow === null) return;
    const tip: number = reelTip(look, blow.strength);
    push(tipX, blow.x * tip);
    push(tipZ, blow.z * tip);
  };

  const advance = (dt: number): void => {
    if (holding > 0) {
      holding -= dt;
      if (holding <= 0) letGo();
    }
    for (const spring of springs) stepSpring(spring, dt);
  };

  const pose = (): void => {
    const low: number = look.sag * Math.max(0, sag.value);
    const tip: ReelTurn = reelTurn({ x: tipX.value, z: tipZ.value }, turn.y);
    turnAbout(rig.root, middle, tip.pitch, tip.roll);
    if (flies) {
      rig.root.position.y -= Math.min(rig.def.lift * scale, low * view.height) * BODY_REEL.drop;
      return;
    }
    const share: number = Math.min(1, Math.hypot(tip.pitch, tip.roll) / look.tip + Math.max(0, sag.value));
    rig.root.position.y += standOn(look, { pitch: turn.x, roll: turn.z }) * scale * share;
    rig.root.scale.x *= 1 + low * BODY_REEL.widen;
    rig.root.scale.y *= 1 - low;
    rig.root.scale.z *= 1 + low * BODY_REEL.widen;
  };

  return {
    ...view,
    hit(color: Color, strength: number, staggers: boolean, blow: Blow | null = null): void {
      if (staggers) stagger(blow);
      view.hit(color, strength, staggers, blow);
    },
    die(thrown: boolean = false): void {
      letGo();
      view.die(thrown);
    },
    revive(): void {
      letGo();
      for (const spring of springs) spring.value = spring.velocity = 0;
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      view.sync(dt, actor, options);
      advance(bodyStep(dt, actor));
      if (Math.max(Math.abs(sag.value), Math.abs(tipX.value), Math.abs(tipZ.value)) > BODY_REEL.rest) pose();
    },
  };
}
