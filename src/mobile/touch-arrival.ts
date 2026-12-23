export const TOUCH_ARRIVAL = {
  className: 'learned',
  glowMs: 2800,
  coveredClass: 'chart-open',
} as const;

const NONE: ReadonlySet<string> = new Set<string>();

export function arrivedSkills(before: readonly (string | null)[], after: readonly (string | null)[]): ReadonlySet<string> {
  const held: readonly string[] = before.filter((skill: string | null): skill is string => skill !== null);
  if (before.length === 0 || held.some((skill: string): boolean => !after.includes(skill))) return NONE;
  return new Set<string>(after.filter((skill: string | null): skill is string => skill !== null && !held.includes(skill)));
}
