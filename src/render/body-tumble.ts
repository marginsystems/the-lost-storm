import type { AnimationClip, Color, Euler } from 'three';
import type { RigTumble } from '../../sim/content/rig-tumble.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Chance } from './actor-clips.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import { ACTOR } from './actor-view.ts';
import { BODY_FALL } from './body-fall.ts';
import type { Blow } from './body-recoil.ts';
import type { Landing } from './fall-dust.ts';

export const BODY_TUMBLE = {
  tipMost: 0.55,
  turnShare: 0.9,
  shortest: 0.2,
  bounce: 0.22,
  bounceTime: 0.17,
} as const;

export interface Tumbling {
  readonly look: RigTumble;
  readonly blow: Blow;
  readonly span: number;
  readonly yaw: number;
  readonly turn: number;
  readonly scale: number;
}

export interface TumblePose {
  readonly lift: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly roll: number;
}

function clampShare(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function easeOut(share: number): number {
  const left: number = 1 - clampShare(share);
  return 1 - left * left * left;
}

function arc(share: number): number {
  const at: number = clampShare(share);
  return 4 * at * (1 - at);
}

export function tumbleTurn(look: RigTumble, yaw: number, blow: Blow, chance: Chance): number {
  if (look.fallsToward === null) return (chance() < 0.5 ? -1 : 1) * look.spin * Math.min(1, blow.strength);
  const wanted: number = angleBetween(yaw + look.fallsToward, Math.atan2(blow.x, blow.z));
  return Math.min(look.spin, Math.max(-look.spin, wanted));
}

export function tumbleSpan(look: RigTumble, deathTime: number): number {
  return Math.max(BODY_TUMBLE.shortest, (look.land * deathTime) / ACTOR.deathSpeed);
}

export function tumbleAt({ look, blow, span, yaw, turn, scale }: Tumbling, age: number): TumblePose {
  const share: number = age / span;
  const peak: number = look.hop * blow.strength;
  const flown: number = peak * arc(share);
  const bounced: number = peak * BODY_TUMBLE.bounce * arc((age - span) / BODY_TUMBLE.bounceTime);
  const tip: number = Math.min(BODY_TUMBLE.tipMost, Math.asin(Math.min(1, flown / (look.reach * scale))));
  const heading: number = yaw + turn * easeOut(share / BODY_TUMBLE.turnShare);
  const [sin, cos]: readonly [number, number] = [Math.sin(heading), Math.cos(heading)];
  return { lift: flown + bounced, pitch: tip * (blow.x * sin + blow.z * cos), yaw: heading, roll: -tip * (blow.x * cos - blow.z * sin) };
}

export function tumbling(view: ActorView, chance: Chance = Math.random): ActorView {
  const { rig } = view;
  const { tumble: look } = rig.def;
  const clip: AnimationClip | undefined = rig.clips.death[0];
  if (look === undefined || clip === undefined) return view;
  const turn: Euler = rig.root.rotation;
  let blow: Blow | null = null;
  let falling: Tumbling | null = null;
  let age: number = 0;
  let landing: Landing | null = null;

  const landed = ({ blow: by }: Tumbling): Landing => ({ x: rig.root.position.x, z: rig.root.position.z, heading: Math.atan2(by.x, by.z), size: view.height / BODY_FALL.height });

  return {
    ...view,
    hit(color: Color, strength: number, stagger: boolean, by: Blow | null = null): void {
      blow = by;
      view.hit(color, strength, stagger, by);
    },
    die(thrown: boolean = false): void {
      if (falling === null && thrown && blow !== null) {
        falling = { look, blow, span: tumbleSpan(look, clip.duration), yaw: turn.y, turn: tumbleTurn(look, turn.y, blow, chance), scale: Math.max(rig.root.scale.x, rig.root.scale.z) };
        age = 0;
      }
      view.die(thrown);
    },
    revive(): void {
      if (falling !== null) turn.y = falling.yaw;
      blow = null;
      falling = null;
      landing = null;
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      if (falling !== null) turn.y = falling.yaw;
      view.sync(dt, actor, options);
      if (falling === null) return;
      const before: number = age;
      age += dt;
      landing = before < falling.span && age >= falling.span ? landed(falling) : null;
      const pose: TumblePose = tumbleAt(falling, age);
      rig.root.position.y += pose.lift;
      turn.set(turn.x + pose.pitch, pose.yaw, turn.z + pose.roll);
    },
    landed: (): Landing | null => landing ?? view.landed(),
  };
}
