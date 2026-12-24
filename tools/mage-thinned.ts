import { MeshoptSimplifier } from 'meshoptimizer';
import type { Skinned } from './mage-worn-parts.ts';

export const THIN = {
  error: 0.00045,
  normal: 0.1,
  pull: 0.6,
  print: 0.015,
  bends: { low: 0.455, high: 0.575 },
  influences: 4,
} as const;

export interface Stretch {
  readonly low: number;
  readonly high: number;
}

export interface ThinPlan {
  readonly error?: number;
  readonly printed?: boolean;
  readonly keeps?: readonly Stretch[];
}

function taken(part: Skinned, kept: readonly number[], indices: readonly number[]): Skinned {
  const from = (values: readonly number[], size: number): number[] => kept.flatMap((index: number): readonly number[] => values.slice(index * size, (index + 1) * size));
  return { material: part.material, positions: from(part.positions, 3), normals: from(part.normals, 3), uvs: from(part.uvs, 2), indices: [...indices], joints: from(part.joints, THIN.influences), weights: from(part.weights, THIN.influences) };
}

export function compacted(part: Skinned, order: readonly number[]): Skinned {
  const kept: number[] = [];
  const places: Map<number, number> = new Map<number, number>();
  const indices: readonly number[] = order.map((corner: number): number => {
    const known: number = places.get(corner) ?? kept.length;
    if (known === kept.length) {
      places.set(corner, known);
      kept.push(corner);
    }
    return known;
  });
  return taken(part, kept, indices);
}

function pullsOf(part: Skinned): readonly (readonly number[])[] {
  const bones: readonly number[] = [...new Set<number>(part.joints.filter((_: number, slot: number): boolean => (part.weights[slot] ?? 0) > 0))].toSorted((first: number, second: number): number => first - second);
  return Array.from({ length: part.positions.length / 3 }, (_: unknown, corner: number): readonly number[] => {
    const slots: readonly number[] = Array.from({ length: THIN.influences }, (_slot: unknown, slot: number): number => corner * THIN.influences + slot);
    return bones.map((bone: number): number => slots.reduce((sum: number, slot: number): number => sum + (part.joints[slot] === bone ? (part.weights[slot] ?? 0) : 0), 0));
  });
}

export function thinned(part: Skinned, { error = THIN.error, printed = false, keeps = [] }: ThinPlan = {}): Skinned {
  const pulls: readonly (readonly number[])[] = pullsOf(part);
  const bones: number = pulls[0]?.length ?? 0;
  const traits: Float32Array = Float32Array.from(pulls.flatMap((pull: readonly number[], corner: number): readonly number[] => [...part.normals.slice(corner * 3, corner * 3 + 3), ...part.uvs.slice(corner * 2, corner * 2 + 2), ...pull]));
  const print: number = printed ? THIN.print : 0;
  const weights: number[] = [THIN.normal, THIN.normal, THIN.normal, print, print, ...Array.from({ length: bones }, (): number => THIN.pull)];
  const whole: readonly Stretch[] = [THIN.bends, ...keeps];
  const kept: Uint8Array = Uint8Array.from({ length: pulls.length }, (_: unknown, corner: number): number => {
    const height: number = part.positions[corner * 3 + 1] ?? 0;
    return whole.some(({ low, high }: Stretch): boolean => height > low && height < high) ? 1 : 0;
  });
  const [order] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(part.indices), Float32Array.from(part.positions), 3, traits, weights.length, weights, kept, 0, error, ['ErrorAbsolute']);
  return compacted(part, [...order]);
}
