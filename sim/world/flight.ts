import type { ProjectileDelivery } from '../content/types.ts';

export const FLIGHT = {
  launch: 0.35,
  arrive: 0.4,
  gatherSeconds: 0.24,
  gatherShare: 0.3,
  settleSeconds: 0.34,
  settleShare: 0.34,
  searches: 26,
} as const;

export interface FlightPlan {
  readonly seconds: number;
  readonly gather: number;
  readonly settle: number;
  readonly cruise: number;
}

function eased(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function easedSum(t: number): number {
  return t * t * t * (1 - t / 2);
}

export function flightPlan(speed: number, range: number): FlightPlan {
  const seconds: number = speed > 0 && range > 0 ? range / speed : 0;
  const gather: number = Math.min(FLIGHT.gatherSeconds, seconds * FLIGHT.gatherShare);
  const settle: number = Math.min(FLIGHT.settleSeconds, seconds * FLIGHT.settleShare);
  const full: number = seconds - (1 - FLIGHT.launch) * gather * 0.5 - (1 - FLIGHT.arrive) * settle * 0.5;
  return { seconds, gather, settle, cruise: full > 0 ? range / full : speed };
}

export function flownAt(plan: FlightPlan, time: number): number {
  const at: number = Math.min(plan.seconds, Math.max(0, time));
  const rising: number = plan.gather > 0 ? Math.min(1, at / plan.gather) : 1;
  const falling: number = plan.settle > 0 ? Math.max(0, (at - (plan.seconds - plan.settle)) / plan.settle) : 0;
  const held: number = (1 - FLIGHT.launch) * plan.gather * (rising - easedSum(rising)) + (1 - FLIGHT.arrive) * plan.settle * easedSum(falling);
  return plan.cruise * (at - held);
}

export function flownFor(plan: FlightPlan, distance: number): number {
  if (distance <= 0) return 0;
  let low: number = 0;
  let high: number = plan.seconds;
  for (let search: number = 0; search < FLIGHT.searches; search += 1) {
    const middle: number = (low + high) / 2;
    if (flownAt(plan, middle) < distance) low = middle;
    else high = middle;
  }
  return high;
}

export function flightReach(age: number, speed: number, range: number): number {
  if (age <= 0) return age * speed;
  const plan: FlightPlan = flightPlan(speed, range);
  return age > plan.seconds ? range + (age - plan.seconds) * speed : flownAt(plan, age);
}

export function flightTravel(delivery: ProjectileDelivery, distanceLeft: number, dt: number): number {
  if (dt <= 0) return 0;
  const plan: FlightPlan = flightPlan(delivery.speed, delivery.range);
  const flown: number = delivery.range - distanceLeft;
  const time: number = flownFor(plan, flown) + dt;
  if (time >= plan.seconds) return distanceLeft;
  return Math.min(distanceLeft, Math.max(0, flownAt(plan, time) - flown));
}

export function flightSpeed(delivery: ProjectileDelivery, distanceLeft: number): number {
  const plan: FlightPlan = flightPlan(delivery.speed, delivery.range);
  const time: number = flownFor(plan, delivery.range - distanceLeft);
  const rising: number = plan.gather > 0 ? FLIGHT.launch + (1 - FLIGHT.launch) * eased(time / plan.gather) : 1;
  const falling: number = plan.settle > 0 ? 1 - (1 - FLIGHT.arrive) * eased((time - (plan.seconds - plan.settle)) / plan.settle) : 1;
  return plan.cruise * Math.min(rising, falling);
}
