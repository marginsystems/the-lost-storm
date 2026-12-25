import type { FlaskResource } from '../../sim/content/flasks.ts';
import type { FlaskState } from '../../sim/world/types.ts';

export function recoveryLevel(flasks: readonly FlaskState[], resource: FlaskResource, current: number, maximum: number): number {
  if (maximum <= 0 || current >= maximum) return 0;
  let pending: number = 0;
  for (const flask of flasks) {
    if (flask.def.resource !== resource) continue;
    for (const dose of flask.doses) pending += dose.rate * dose.timeLeft;
  }
  return pending > 0 ? Math.min(1, (current + pending) / maximum) : 0;
}
