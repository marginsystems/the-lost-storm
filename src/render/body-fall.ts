import type { AnimationAction, AnimationClip, Object3D } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Chance } from './actor-clips.ts';
import type { Blow } from './body-recoil.ts';
import type { Landing } from './fall-dust.ts';
import type { FallShape } from './fall-shape.ts';
import { fallShape, timeFallen } from './fall-shape.ts';
import { createFloorRest, NOTHING_RESTS, type FloorRest, type FloorBody } from './floor-rest.ts';
import { createHeldDrop, droppedShape, type HeldDrop } from './held-drop.ts';

export const BODY_FALL = {
  pace: 1.25,
  shortest: 0.42,
  longest: 0.68,
  weakest: 1.35,
  height: 1.8,
  middle: 0.35,
  heavyLeast: 0.9,
  heavyMost: 1.4,
  gather: 0.5,
  settlePace: 1.1,
  settleBlend: 0.16,
  lastPart: 0.06,
  alike: 0.45,
  turnMost: Math.PI / 2,
  turnShare: 0.7,
  tip: 0.34,
  hop: 0.2,
  hopFrom: 0.6,
  hopShare: 0.62,
  bounce: 0.075,
  bounceTime: 0.17,
} as const;

export interface Tumble {
  readonly turn: readonly [number, number, number];
  readonly lift: number;
}

export interface FallStart {
  readonly clip: AnimationClip;
  readonly time: number;
}

export interface BodyFall {
  prepare(): void;
  blame(by: Blow | null): void;
  begin(yaw: number, height: number, chance: Chance): FallStart | null;
  step(dt: number, action: AnimationAction): Tumble | null;
  meetFloor(dt: number, floor: number, settled: boolean): void;
  landed(): Landing | null;
  resting(): boolean;
  reset(): void;
}

interface Choice {
  readonly clip: AnimationClip;
  readonly shape: FallShape;
  readonly turn: number;
}

interface Falling {
  readonly shape: FallShape;
  readonly span: number;
  readonly yaw: number;
  readonly turn: number;
  readonly alongX: number;
  readonly alongZ: number;
  readonly power: number;
  readonly size: number;
  age: number;
}

export function dropShare(share: number): number {
  const at: number = Math.min(1, Math.max(0, share));
  return at * (BODY_FALL.gather + (1 - BODY_FALL.gather) * at);
}

function easeOut(share: number): number {
  const left: number = 1 - Math.min(1, Math.max(0, share));
  return 1 - left * left * left;
}

function clipTime(shape: FallShape, share: number): number {
  return timeFallen(shape, dropShare(share));
}

export function fallTurn(shape: FallShape, yaw: number, blow: Pick<Blow, 'x' | 'z'> | null): number {
  return shape.heading === null || blow === null ? 0 : angleBetween(yaw + shape.heading, Math.atan2(blow.x, blow.z));
}

export function fallSpan(shape: FallShape, blow: Blow | null, height: number): number {
  const size: number = Math.min(BODY_FALL.heavyMost, Math.max(BODY_FALL.heavyLeast, Math.sqrt(height / BODY_FALL.height)));
  const natural: number = (shape.land - shape.from) / BODY_FALL.pace;
  return Math.min(BODY_FALL.longest * (blow === null ? BODY_FALL.weakest : 1), Math.max(BODY_FALL.shortest, natural)) * size;
}

function choose(choices: readonly Choice[], chance: Chance): Choice | null {
  const least: number = Math.min(...choices.map((choice: Choice): number => Math.abs(choice.turn)));
  const alike: readonly Choice[] = choices.filter((choice: Choice): boolean => Math.abs(choice.turn) <= least + BODY_FALL.alike);
  return alike[Math.floor(chance() * alike.length)] ?? alike[0] ?? null;
}

function landingOf(root: Object3D, heading: number, size: number): Landing {
  const reach: number = BODY_FALL.height * BODY_FALL.middle * size;
  return { x: root.position.x + Math.sin(heading) * reach, z: root.position.z + Math.cos(heading) * reach, heading, size };
}

const SHAPES: WeakMap<readonly AnimationClip[], Map<AnimationClip, FallShape>> = new WeakMap<readonly AnimationClip[], Map<AnimationClip, FallShape>>();

function shapesOf(clips: readonly AnimationClip[]): Map<AnimationClip, FallShape> {
  const known: Map<AnimationClip, FallShape> = SHAPES.get(clips) ?? new Map<AnimationClip, FallShape>();
  SHAPES.set(clips, known);
  return known;
}

const emptyHands = (): readonly Object3D[] => [];

export function createBodyFall(root: Object3D, clips: readonly AnimationClip[], hips: Object3D | null, head: Object3D | null, inHands: () => readonly Object3D[] = emptyHands, resting: FloorBody = NOTHING_RESTS): BodyFall {
  const lie: FloorRest = createFloorRest(root, resting);
  const drop: HeldDrop = createHeldDrop();
  const shapes: Map<AnimationClip, FallShape> = shapesOf(clips);
  let falling: Falling | null = null;
  let blow: Blow | null = null;
  let landing: Landing | null = null;
  const shapeOf = (clip: AnimationClip): FallShape | null => {
    if (hips === null || head === null) return null;
    const shape: FallShape = shapes.get(clip) ?? fallShape(root, clip, hips, head);
    shapes.set(clip, shape);
    return shape;
  };
  return {
    prepare(): void {
      for (const clip of clips) shapeOf(clip);
      for (const holder of inHands()) droppedShape(holder);
    },
    blame(by: Blow | null): void {
      blow = by;
      drop.blame(by);
    },
    begin(yaw: number, height: number, chance: Chance): FallStart | null {
      const choices: Choice[] = [];
      for (const clip of clips) {
        const shape: FallShape | null = shapeOf(clip);
        if (shape !== null) choices.push({ clip, shape, turn: fallTurn(shape, yaw, blow) });
      }
      const chosen: Choice | null = choose(choices, chance);
      if (chosen === null) return null;
      const turn: number = Math.min(BODY_FALL.turnMost, Math.max(-BODY_FALL.turnMost, chosen.turn));
      falling = { shape: chosen.shape, span: fallSpan(chosen.shape, blow, height), yaw, turn, alongX: blow?.x ?? 0, alongZ: blow?.z ?? 0, power: blow?.strength ?? 0, size: height / BODY_FALL.height, age: 0 };
      drop.begin(inHands());
      return { clip: chosen.clip, time: chosen.shape.from };
    },
    step(dt: number, action: AnimationAction): Tumble | null {
      if (falling === null) return null;
      const before: number = falling.age;
      falling.age += dt;
      const { shape, span, age } = falling;
      const share: number = Math.min(1, age / span);
      const arrival: number = (shape.land - clipTime(shape, 1 - BODY_FALL.lastPart)) / (BODY_FALL.lastPart * span);
      const settling: number = Math.min(1, Math.max(0, (age - span) / BODY_FALL.settleBlend));
      if (share < 1 && dt > 0) action.timeScale = (clipTime(shape, share) - clipTime(shape, before / span)) / dt;
      else if (share >= 1) action.timeScale = arrival + (BODY_FALL.settlePace - arrival) * settling;
      const yaw: number = falling.yaw + falling.turn * easeOut(share / BODY_FALL.turnShare);
      const tip: number = Math.sin(Math.PI * share) * BODY_FALL.tip * falling.power;
      const thrown: number = Math.max(0, falling.power - BODY_FALL.hopFrom) * BODY_FALL.hop;
      const flown: number = Math.min(1, share / BODY_FALL.hopShare);
      landing = before < span && age >= span ? landingOf(root, yaw + (shape.heading ?? 0), falling.size) : null;
      const bounced: number = Math.min(1, Math.max(0, (age - span) / BODY_FALL.bounceTime));
      const lift: number = 4 * (thrown * flown * (1 - flown) + BODY_FALL.bounce * bounced * (1 - bounced)) * falling.size;
      return {
        turn: [tip * (falling.alongX * Math.sin(yaw) + falling.alongZ * Math.cos(yaw)), yaw, -tip * (falling.alongX * Math.cos(yaw) - falling.alongZ * Math.sin(yaw))],
        lift,
      };
    },
    meetFloor(dt: number, floor: number, settled: boolean): void {
      if (falling === null) return;
      if (settled) lie.hold();
      else lie.apply(dt, floor, dropShare(falling.age / falling.span), falling.size);
      if (!(settled && drop.resting())) drop.step(dt, floor);
    },
    landed: (): Landing | null => landing,
    resting: (): boolean => drop.resting(),
    reset(): void {
      falling = null;
      landing = null;
      blow = null;
      lie.undo();
      drop.reset();
    },
  };
}
