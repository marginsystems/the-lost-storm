import type { WorldEvent } from '../../sim/world/types.ts';

export function pointsGained(events: readonly WorldEvent[], hero: number): number {
  return events.reduce((sum: number, event: WorldEvent): number => (event.type === 'chart_point' && event.hero === hero ? sum + event.points : sum), 0);
}

export function lastLevelUp(events: readonly WorldEvent[], hero: number): WorldEvent | null {
  return events.findLast((event: WorldEvent): boolean => event.type === 'level_up' && event.hero === hero) ?? null;
}
