import type { Vector3 } from 'three';
import { smooth, type ClothPart } from './mage-cloth-shape.ts';
import { piping } from './mage-notions.ts';
import { raised, skirtOf, spotOn, steps, type Cloth, type Field, type Place, type SkirtPlan } from './mage-tailor.ts';

interface HemShape {
  readonly sides: number;
  readonly front: number;
  readonly bias?: number;
}

const HEM = { startsAt: 0.36, curve: 2 } as const;

export function tailoredSkirt(torso: Field, plan: SkirtPlan, { sides, front, bias = 0 }: HemShape): Cloth {
  const skirt: Cloth = skirtOf(torso, plan);
  const grid = skirt.grid.map((line: readonly Vector3[], row: number): readonly Vector3[] => line.map((point: Vector3, column: number): Vector3 => {
    const angle: number = (plan.start / 360 + (column % plan.columns) / plan.columns) * 2 * Math.PI;
    const roll: number = Math.sin(angle);
    const lift: number = sides * roll ** HEM.curve + front * Math.max(0, Math.cos(angle)) ** HEM.curve + bias * roll;
    return point.clone().setY(point.y + lift * smooth(HEM.startsAt, 1, row / plan.rows));
  }));
  return { grid, facing: skirt.facing };
}

export function waistLining(torso: Field): Cloth {
  return skirtOf(torso, {
    top: 1.007,
    hem: 0.846,
    rows: 4,
    columns: 32,
    start: -180,
    room: (_: number, drop: number): number => -0.021 - 0.023 * drop,
  });
}

export function welt(material: string, piece: Cloth, along: number, path: (t: number) => Place, lift: number, radius: number): ClothPart {
  const points: Vector3[] = steps(along).map((t: number): Vector3 => raised(spotOn(piece, path(t)), lift));
  return piping(material, points, radius);
}
