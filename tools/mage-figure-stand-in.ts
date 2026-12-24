import { CylinderGeometry, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { within } from './mage-cloth-shape.ts';
import { legOn, type BareLeg } from './mage-leg-run.ts';
import { girthOf } from './mage-tailor.ts';
import type { Figure } from './mage-uniforms.ts';

export interface Bulge {
  readonly at: Vector3;
  readonly size: Vector3;
}

interface Limb {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly radius: number;
}

export const STAND_IN = {
  chest: { at: new Vector3(0, 1.12, -0.018), size: new Vector3(0.125, 0.17, 0.095) },
  hips: { at: new Vector3(0, 0.9, -0.01), size: new Vector3(0.15, 0.24, 0.11) },
  hair: { at: new Vector3(0, 1.41, -0.016), size: new Vector3(0.098, 0.115, 0.1) },
  neck: { from: new Vector3(0, 1.2, -0.026), to: new Vector3(0, 1.34, -0.026), radius: 0.036 },
  arm: { from: new Vector3(0.1, 1.2255, -0.0243), to: new Vector3(0.289, 1.107, -0.02), radius: 0.03 },
  leg: { from: new Vector3(0.08, 0.05, 0), to: new Vector3(0.08, 0.85, 0), radius: 0.07 },
} as const;

const SEGMENTS = { around: 64, up: 40, limb: 48 } as const;

function soupOf(geometries: readonly BufferGeometry[]): Soup {
  const corners: number[] = [];
  for (const geometry of geometries) for (const value of geometry.toNonIndexed().getAttribute('position').array) corners.push(value);
  return { corners: Float64Array.from(corners) };
}

function bulge({ at, size }: Bulge): BufferGeometry {
  return new SphereGeometry(1, SEGMENTS.around, SEGMENTS.up).scale(size.x, size.y, size.z).translate(at.x, at.y, at.z);
}

function limb({ from, to, radius }: Limb): BufferGeometry {
  const way: Vector3 = to.clone().sub(from);
  const turn: Quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize());
  return new CylinderGeometry(radius, radius, way.length(), SEGMENTS.limb, 16, true).applyMatrix4(new Matrix4().compose(from.clone().lerp(to, 0.5), turn, new Vector3(1, 1, 1)));
}

export function bothLimbs(plan: Limb, radius: number = plan.radius, to: Vector3 = plan.to): Soup {
  const one: BufferGeometry = limb({ from: plan.from, to, radius });
  return soupOf([one, one.clone().applyMatrix4(new Matrix4().makeScale(-1, 1, 1))]);
}

export function standInLegs(wider: number = 0): BareLeg {
  const { leg } = STAND_IN;
  return { shin: bothLimbs(leg), thigh: bothLimbs(leg, leg.radius + wider) };
}

export function standInLeg(wider: number = 0): BareLeg {
  return legOn(standInLegs(wider), 'left');
}

export function depthIn({ at, size }: Bulge, point: Vector3): number {
  return 1 - point.clone().sub(at).divide(size).length();
}

export function standIn(): Figure {
  const { chest, hips, hair, neck, arm } = STAND_IN;
  return {
    torso: girthOf(soupOf([bulge(chest), bulge(hips)]), { low: 0.76, high: 1.17, step: 0.01, angles: 72, middle: 0.005, reach: 0.4, passes: 4 }),
    neck: girthOf(soupOf([limb(neck)]), { low: 1.262, high: 1.294, step: 0.004, angles: 36, middle: neck.from.z, reach: 0.07, passes: 0 }),
    shoulders: within(soupOf([bulge(chest)]), new Vector3(-0.006, 1.08, -0.2), new Vector3(0.2, 1.3, 0.2)),
    arms: soupOf([limb(arm)]),
    hair: soupOf([bulge(hair)]),
  };
}
