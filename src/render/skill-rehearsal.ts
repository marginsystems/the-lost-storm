import { flightPlan, flownFor } from '../../sim/world/flight.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import { REHEARSAL, type Rehearsal } from '../../sim/world/skill-rehearsal.ts';

export { rehearse, REHEARSAL, type Rehearsal } from '../../sim/world/skill-rehearsal.ts';

export function stillTime(plan: Rehearsal): number {
  const held: number = plan.release - plan.windup;
  const delivery = plan.skill.delivery;
  if (delivery.type === 'projectile') {
    const arrival: number = flownFor(flightPlan(delivery.speed, delivery.range), plan.span - SKILLS.projectileOrigin - delivery.radius);
    return Math.min(plan.cycle - REHEARSAL.step, plan.windup + arrival + REHEARSAL.stillImpact);
  }
  if (delivery.type === 'summon') return plan.windup + REHEARSAL.stillSummon;
  const after: number = held > 0 ? Math.min(held / 2, REHEARSAL.stillChannel) : REHEARSAL.stillImpact;
  return plan.windup + after;
}
