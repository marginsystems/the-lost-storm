import type { Vector3 } from 'three';
import { mageSkirtLeft, mageSkirtPull } from '../src/render/mage-skirt-lift.ts';
import { smooth } from './mage-cloth-shape.ts';
import { blended, wornShares, type Shares, type WornFace, type WornPoint } from './mage-worn-parts.ts';

export const LAP = { back: -0.02, front: 0.07, high: 0.93, low: 0.8, share: 0.62, middle: 0.025, over: 0.085 } as const;

export type Lap = (own: Shares, at: Vector3) => Shares;

export function lapShare({ x, y, z }: Vector3): number {
  const { back, front, high, low, share, middle, over } = LAP;
  return share * smooth(middle, over, Math.abs(x)) * smooth(back, front, z) * (1 - smooth(low, high, y));
}

export function lapOver(legs: readonly WornFace[]): Lap {
  const sideOf = (sign: number): ((at: Vector3) => Shares) => wornShares(legs.filter((face: WornFace): boolean => face.every(({ at }: WornPoint): boolean => at.x * sign > 0)));
  const [onLeft, onRight] = [sideOf(1), sideOf(-1)];
  return (own: Shares, at: Vector3): Shares => {
    const share: number = lapShare(at);
    if (share === 0) return own;
    const lowered: Vector3 = at.clone().setY(Math.min(at.y, LAP.low));
    return blended(own, at.x > 0 ? onLeft(lowered) : onRight(lowered), share);
  };
}

export function skirtShares(at: Vector3): Shares {
  const pull: number = mageSkirtPull(at.y);
  const left: number = mageSkirtLeft(at.x);
  return new Map<string, number>([['DEF-thigh.L', pull * left], ['DEF-thigh.R', pull * (1 - left)], ['DEF-spine', 1 - pull]]);
}
