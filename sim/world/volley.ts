import type { ProjectileDelivery } from '../content/types.ts';

const VOLLEY = { fanDegrees: 6 } as const;

export interface VolleyBolt {
  readonly degrees: number;
  readonly shares: boolean;
}

function fanned(size: number): readonly VolleyBolt[] {
  return Array.from({ length: size }, (_: unknown, at: number): VolleyBolt => ({ degrees: (at - (size - 1) / 2) * VOLLEY.fanDegrees, shares: true }));
}

export function volleyBolts(delivery: ProjectileDelivery): readonly VolleyBolt[] {
  const count: number = Math.max(1, Math.round(delivery.count));
  const fan: number = Math.max(0, Math.round(delivery.fan ?? 0));
  const middle: number = Math.floor((count - 1) / 2);
  const lanes: readonly VolleyBolt[] = Array.from({ length: count }, (_: unknown, index: number): VolleyBolt => ({ degrees: (index - (count - 1) / 2) * delivery.spreadDegrees, shares: delivery.oncePerVolley === true }));
  if (fan === 0) return lanes;
  const odd: number = count % 2;
  const own: readonly VolleyBolt[] = odd === 1 ? [] : lanes.slice(middle, middle + 1).map((lane: VolleyBolt): VolleyBolt => ({ degrees: lane.degrees, shares: true }));
  return [...lanes.slice(0, middle), ...own, ...fanned(fan + odd), ...lanes.slice(middle + 1)];
}
