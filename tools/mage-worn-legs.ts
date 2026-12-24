import type { Document } from '@gltf-transform/core';
import { Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import type { Fitted } from './mage-heels.ts';
import { kneeCap, legOn, legShares, RUN, underKnee, type BareLeg } from './mage-leg-run.ts';
import type { LegSide } from './mage-net-shape.ts';
import { mirrored } from './mage-tailor.ts';
import { blended, facesOf, garments, held, soupOf, wornShares, type Garment, type Shares, type Skinned, type WornFace, type WornPoint } from './mage-worn-parts.ts';

export const WORN_LEGS = {
  thigh: 'Mage_Leather_Legs',
  shin: 'Mage_Woven_Boots',
  skin: 'skin',
  foot: 'cloth',
  heel: new Vector3(0.0548, 0.062, -0.034),
} as const;

export const SIDES: readonly LegSide[] = ['left', 'right'];

const AXES: readonly string[] = ['x', 'y', 'z'];

export interface WornLegs {
  readonly leg: BareLeg;
  readonly on: (at: Vector3) => Shares;
  readonly normalAt: (at: Vector3) => Vector3;
}

export function normalsOn(worn: readonly Garment[]): (at: Vector3) => Vector3 {
  const faces: readonly WornFace[] = facesOf(worn.map(({ part, points, material }: Garment): Garment => ({
    part, material,
    points: points.map(({ at }: WornPoint, corner: number): WornPoint => ({ at, shares: new Map<string, number>(AXES.map((axis: string, slot: number): [string, number] => [axis, part.normals[corner * 3 + slot] ?? 0])) })),
  })));
  const near: (at: Vector3) => Shares = wornShares(faces);
  return (at: Vector3): Vector3 => {
    const shares: Shares = near(at);
    return new Vector3().fromArray(AXES.map((axis: string): number => shares.get(axis) ?? 0)).normalize();
  };
}

export function wornLegs(wardrobe: Document): WornLegs {
  const { thigh, shin, skin, foot } = WORN_LEGS;
  const worn = (piece: string, material: string): readonly WornFace[] => facesOf(garments(wardrobe, [piece], material));
  const [thighFaces, shinFaces] = [worn(thigh, skin), worn(shin, skin)];
  const leg: BareLeg = { thigh: soupOf(thighFaces), shin: soupOf(shinFaces) };
  const onThigh: (at: Vector3) => Shares = wornShares(thighFaces);
  const [left, right] = [legOn(leg, 'left'), legOn(leg, 'right')];
  const settled = (at: Vector3): Vector3 => {
    const under: Vector3 = underKnee(at.x > 0 ? left : right, at.clone().setX(Math.abs(at.x)));
    return under.setX(Math.sign(at.x) * under.x);
  };
  const along: (at: Vector3) => Shares = legShares((at: Vector3): Shares => onThigh(settled(at)), wornShares([...shinFaces, ...worn(shin, foot)]));
  const on = (at: Vector3): Shares => {
    const share: number = kneeCap(at.x > 0 ? left : right, at.clone().setX(Math.abs(at.x)));
    return share === 0 ? along(at) : blended(along(at), onThigh(at.clone().setY(RUN.cap.above)), share);
  };
  return { leg, on, normalAt: normalsOn(garments(wardrobe, [thigh], skin)) };
}

export function fittedOn({ on }: Pick<WornLegs, 'on'>, jointOf: (name: string) => number): (fitted: Fitted) => readonly Skinned[] {
  return ({ part, hold }: Fitted): readonly Skinned[] => SIDES.map((side: LegSide): Skinned => {
    const sided: ClothPart = side === 'left' ? part : mirrored(part);
    if (hold === 'foot') return held(sided, on, jointOf);
    const at: Vector3 = hold === 'heel' ? WORN_LEGS.heel : hold;
    const seat: Shares = on(side === 'left' ? at : at.clone().setX(-at.x));
    return held(sided, (): Shares => seat, jointOf);
  });
}
