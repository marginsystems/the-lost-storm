import type { MomentJoining } from '../content/moment-types.ts';

export function joinChance(rule: MomentJoining | undefined, level: number): number {
  if (rule === undefined || level < rule.from || level > rule.to) return 0;
  return Math.min(rule.max, rule.perLevel * (level - rule.from + 1));
}
