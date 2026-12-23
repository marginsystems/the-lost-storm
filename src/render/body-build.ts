import { Color } from 'three';
import type { MonsterDef } from '../../sim/content/types.ts';
import type { BodyJoints } from './body-joints.ts';

export const BODY_BUILD = {
  size: 0.075,
  chest: 0.065,
  head: 0.07,
  arms: 0.06,
  steps: { size: 0.618034, chest: 0.754878, head: 0.569840, arms: 0.819173, stand: 0.381966 },
  looks: [
    { skin: '#ffffff', grain: 1, vein: 1 },
    { skin: '#bccbd2', grain: 0.8, vein: 1.7 },
    { skin: '#f0d6c6', grain: 1.27, vein: 0.6 },
  ],
} as const;

export interface BodyLook {
  readonly skin: string;
  readonly grain: number;
  readonly vein: number;
}

export interface BodyBuild {
  readonly size: number;
  readonly chest: number;
  readonly head: number;
  readonly arms: number;
  readonly stand: number;
  readonly look: number;
}

export const PLAIN_BUILD: BodyBuild = { size: 1, chest: 1, head: 1, arms: 1, stand: 0, look: 0 };

function spread(count: number, step: number, reach: number): number {
  return 1 + (((0.5 + count * step) % 1) * 2 - 1) * reach;
}

export function varies(def: Pick<MonsterDef, 'boss' | 'crest'>): boolean {
  return def.boss === null && def.crest === undefined;
}

export function bodyBuild(count: number): BodyBuild {
  const { steps } = BODY_BUILD;
  return {
    size: spread(count, steps.size, BODY_BUILD.size),
    chest: spread(count, steps.chest, BODY_BUILD.chest),
    head: spread(count, steps.head, BODY_BUILD.head),
    arms: spread(count, steps.arms, BODY_BUILD.arms),
    stand: (count * steps.stand) % 1,
    look: count % BODY_BUILD.looks.length,
  };
}

export function lookOf(build: BodyBuild): BodyLook {
  return BODY_BUILD.looks[build.look] ?? BODY_BUILD.looks[0];
}

export function tintedBy(tint: string, look: BodyLook): string {
  return `#${new Color(tint).multiply(new Color(look.skin)).getHexString()}`;
}

export function shapeBody(joints: Pick<BodyJoints, 'upperChest' | 'head' | 'arms'>, build: BodyBuild): void {
  const carried: number = joints.upperChest === undefined ? 1 : build.chest;
  joints.upperChest?.scale.multiplyScalar(build.chest);
  joints.head?.scale.multiplyScalar(build.head / carried);
  for (const arm of joints.arms) arm.scale.multiplyScalar(build.arms);
}
