import type { Group, Mesh } from 'three';
import { disposeObject } from './effect-shapes.ts';
import type { ShotTail, SolidBody } from './shot-bodies.ts';

export const SPENT_SHOTS = {
  kept: 12,
  tailTime: 0.1,
  settle: 45,
  stay: 1.5,
  sink: 0.4,
  quiver: 0.12,
  quiverRate: 62,
  quiverDamp: 7,
  floorPitch: 0.4,
  wallPitch: 0.06,
  bury: 0.24,
  longestFrame: 0.1,
} as const;

export type Landing = 'body' | 'wall' | 'floor' | 'air';

const STICKS: Readonly<Record<SolidBody, boolean>> = { quarrel: true, needle: true, thorn: true, stone: false, bone: false };

export interface ShotStop {
  readonly hit: boolean;
  readonly blocked: boolean;
  readonly cutShort: boolean;
}

export function landingOf({ hit, blocked, cutShort }: ShotStop): Landing {
  if (hit) return blocked ? 'wall' : 'body';
  return cutShort ? 'air' : 'floor';
}

export function staysAfter(body: SolidBody, landing: Landing): boolean {
  return landing === 'air' || (landing !== 'body' && STICKS[body]);
}

function eased(share: number): number {
  const clamped: number = Math.min(1, Math.max(0, share));
  return clamped * clamped * (3 - 2 * clamped);
}

export interface SpentPose {
  readonly pitch: number;
  readonly up: number;
  readonly along: number;
  readonly size: number;
}

export function spentPose(landing: Landing, age: number, nose: number, drop: number, still: boolean): SpentPose {
  const spent = SPENT_SHOTS;
  if (landing === 'air') return { pitch: 0, up: 0, along: 0, size: 1 - eased(age / spent.tailTime) };
  const settled: number = 1 - Math.exp(-spent.settle * age);
  const shiver: number = still ? 0 : spent.quiver * Math.exp(-spent.quiverDamp * age) * Math.sin(spent.quiverRate * age);
  const pitch: number = settled * (landing === 'wall' ? spent.wallPitch : spent.floorPitch) + shiver;
  const shaft: number = nose - settled * Math.min(spent.bury, nose / 2);
  const tip: number = landing === 'wall' ? 0 : nose;
  return { pitch, up: shaft * Math.sin(pitch) - (landing === 'floor' ? settled * drop : 0), along: tip - shaft * Math.cos(pitch), size: 1 - eased((age - spent.stay) / spent.sink) };
}

export interface SpentShot {
  readonly mesh: Mesh | Group;
  readonly solid: Mesh | null;
  readonly tail: ShotTail;
  readonly tailLength: number;
  readonly size: number;
  readonly nose: number;
  readonly drop: number;
  readonly landing: Landing;
}

export interface SpentShots {
  keep(shot: SpentShot): void;
  update(dt: number, still: boolean): void;
  clear(): void;
  readonly count: number;
}

interface Resting {
  readonly shot: SpentShot;
  age: number;
}

function sticks({ solid, landing }: SpentShot): boolean {
  return solid !== null && landing !== 'air';
}

export function createSpentShots(): SpentShots {
  let resting: Resting[] = [];

  const pose = ({ shot, age }: Resting, still: boolean): boolean => {
    const drawn: number = Math.max(0, 1 - age / SPENT_SHOTS.tailTime);
    shot.tail.mesh.visible = drawn > 0;
    if (drawn > 0) shot.tail.pose(shot.tailLength * drawn, drawn, age);
    if (shot.solid === null) return drawn > 0;
    const stuck: SpentPose = spentPose(shot.landing, age, shot.nose, shot.drop, still);
    shot.solid.rotation.x = stuck.pitch;
    shot.solid.position.set(0, stuck.up, stuck.along);
    shot.solid.scale.setScalar(Math.max(Number.EPSILON, stuck.size * shot.size));
    return stuck.size > 0;
  };

  return {
    get count(): number {
      return resting.length;
    },
    keep(shot: SpentShot): void {
      const staying: Resting[] = resting.filter((one: Resting): boolean => sticks(one.shot) && one.age < SPENT_SHOTS.stay);
      const oldest: Resting | undefined = staying[0];
      if (sticks(shot) && staying.length >= SPENT_SHOTS.kept && oldest !== undefined) oldest.age = SPENT_SHOTS.stay;
      resting.push({ shot, age: 0 });
    },
    update(dt: number, still: boolean): void {
      resting = resting.filter((one: Resting): boolean => {
        one.age += dt;
        if (pose(one, still)) return true;
        disposeObject(one.shot.mesh);
        return false;
      });
    },
    clear(): void {
      for (const { shot } of resting) disposeObject(shot.mesh);
      resting = [];
    },
  };
}
