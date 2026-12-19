import { MAX_STEP } from '../sim/world/step.ts';
import type { WorldEvent } from '../sim/world/types.ts';

const TICKS = {
  spent: 1e-5,
} as const;

export function changedZone(events: readonly WorldEvent[]): boolean {
  return events.some((event: WorldEvent): boolean => event.type === 'zone_changed');
}

export function worldTicks(dt: number, tick: (step: number) => readonly WorldEvent[]): WorldEvent[] {
  const events: WorldEvent[] = [];
  let remaining: number = dt;
  while (remaining > TICKS.spent && !changedZone(events)) {
    const step: number = Math.min(MAX_STEP, remaining);
    events.push(...tick(step));
    remaining -= step;
  }
  return events;
}
