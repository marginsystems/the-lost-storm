import type { AreaDelivery } from '../content/shape-types.ts';

export function stokeHeat(delivery: AreaDelivery, pulses: number): number {
  if (delivery.stoke === null) return 0;
  return Math.min(delivery.stoke.max, delivery.stoke.perPulse * pulses);
}
