import { type Object3D, Vector3 } from 'three';
import { directionOf, type ReadonlyVec2, type Vec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import type { Mote, Shed, Source } from './hit-matter.ts';
import { shed } from './hit-matter.ts';
import { SLAM_MATTER } from './slam-matter.ts';

export const HEAVY_TREAD = {
  lifted: 0.11,
  down: 0.05,
  leap: 0.6,
  run: 3.3,
  most: 12,
  height: 0.05,
  wetFrom: 0.25,
  feet: ['ball_l', 'ball_r'],
  apart: 0.2,
} as const;

export interface Tread {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly weight: number;
}

const GRIT: Shed = { kind: 'streak', count: 3, colors: [0x5a5651, 0x403e40, 0x7a746b], speed: { from: 0.4, to: 1.5 }, lift: { from: 0.9, to: 2.3 }, life: { from: 0.18, to: 0.34 }, size: { from: 0.01, to: 0.024 }, spread: Math.PI, stretch: 0.006, gravity: 16, drag: 1, glow: 0.65, cover: 0.95 };

const DUST: Shed = { kind: 'puff', count: 4, colors: [0x6d6760, 0x57534f], speed: { from: 0.5, to: 1.4 }, lift: { from: 0.04, to: 0.3 }, life: { from: 0.3, to: 0.6 }, size: { from: 0.14, to: 0.28 }, spread: Math.PI, stretch: 0, gravity: -0.1, drag: 3.6, glow: 0.32, cover: 0.24 };

const DROPS: Shed = { kind: 'streak', count: 5, colors: [0x8fa3b8, 0x6f8296, 0xb4c4d4], speed: { from: 0.7, to: 2 }, lift: { from: 1, to: 2.5 }, life: { from: 0.14, to: 0.28 }, size: { from: 0.004, to: 0.008 }, spread: Math.PI, stretch: 0.03, gravity: 14, drag: 0.8, glow: 0.42, cover: 0.3 };

export function treadMotes(tread: Tread, wet: boolean, density: number, random: () => number): Mote[] {
  const from: Source = { x: tread.x, y: HEAVY_TREAD.height, z: tread.z, dirX: tread.dirX, dirZ: tread.dirZ, weight: tread.weight, crit: false };
  return [GRIT, DUST, ...(wet ? [DROPS] : [])].flatMap((look: Shed): Mote[] => shed(look, from, density, random));
}

export function landingTreads(at: ReadonlyVec2, direction: ReadonlyVec2): readonly Tread[] {
  const foot = (side: number): Tread => ({ x: at.x + direction.z * side * HEAVY_TREAD.apart, z: at.z - direction.x * side * HEAVY_TREAD.apart, dirX: direction.x, dirZ: direction.z, weight: 1 });
  return [foot(-1), foot(1)];
}

export function wetFloor({ zone }: Pick<World, 'zone'>): boolean {
  return zone.weather.wet >= HEAVY_TREAD.wetFrom;
}

const waiting: Tread[] = [];

export function leaveTread(tread: Tread): void {
  if (waiting.length < HEAVY_TREAD.most) waiting.push(tread);
}

export function takeTreads(): Tread[] {
  return waiting.splice(0);
}

interface Foot {
  readonly bone: Object3D;
  peak: number;
}

export type TreadWatch = (actor: Pick<ActorPose, 'facing' | 'gait' | 'deadTime'>, options: Pick<SyncOptions, 'seen' | 'floor'>) => void;

export function watchTreads(root: Object3D, scale: number, leave: (tread: Tread) => void): TreadWatch {
  const at: Vector3 = new Vector3();
  const feet: readonly Foot[] = HEAVY_TREAD.feet.flatMap((name: string): Foot[] => {
    const bone: Object3D | undefined = root.getObjectByName(name);
    return bone === undefined ? [] : [{ bone, peak: 0 }];
  });
  return ({ facing, gait, deadTime }: Pick<ActorPose, 'facing' | 'gait' | 'deadTime'>, { seen, floor }: Pick<SyncOptions, 'seen' | 'floor'>): void => {
    for (const foot of feet) {
      const rise: number = at.setFromMatrixPosition(foot.bone.matrixWorld).y - floor;
      if (!seen || deadTime > 0) foot.peak = 0;
      else if (rise > HEAVY_TREAD.lifted * scale) foot.peak = Math.max(foot.peak, rise);
      if (foot.peak === 0 || rise > HEAVY_TREAD.down * scale) continue;
      const ahead: Vec2 = directionOf(facing);
      leave({ x: at.x, z: at.z, dirX: ahead.x, dirZ: ahead.z, weight: Math.min(1, Math.max(gait / HEAVY_TREAD.run, foot.peak / (HEAVY_TREAD.leap * scale))) });
      foot.peak = 0;
    }
  };
}

export function treading(view: ActorView, scale: number): ActorView {
  if (scale < SLAM_MATTER.heavyBody) return view;
  const watch: TreadWatch = watchTreads(view.rig.root, scale, leaveTread);
  return {
    ...view,
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      view.sync(dt, actor, options);
      watch(actor, options);
    },
  };
}
