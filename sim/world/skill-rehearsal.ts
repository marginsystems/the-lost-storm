import type { SkillDef } from '../content/types.ts';
import { directionOf, facingOf, type ReadonlyVec2, type Vec2 } from '../math.ts';
import { glidesWith } from './momentum.ts';

export const REHEARSAL = {
  start: 0.18,
  pace: 0.68,
  step: 1 / 60,
  longestFrame: 0.12,
  rest: 0.94,
  charge: 0.65,
  channel: 1.75,
  area: 1.65,
  summon: 2.6,
  mid: 24,
  stanceAngle: 1.29,
  aimAngle: 1.465,
  contact: 1.58,
  near: 1.1,
  distant: 3.9,
  edge: 0.84,
  gap: 1.17,
  spread: 1.36,
  flank: 0.86,
  stagger: 0.19,
  rear: { x: -1.06, z: -1.04 },
  side: { x: -2.01, z: 0.62 },
  close: { back: 0.52, front: 1.03 },
  spinStride: 0.42,
  stillChannel: 0.56,
  stillImpact: 0.075,
  stillSummon: 0.86,
} as const;

export interface Rehearsal {
  readonly skill: SkillDef;
  readonly windup: number;
  readonly release: number;
  readonly cycle: number;
  readonly angle: number;
  readonly origin: Vec2;
  readonly aim: Vec2;
  readonly spots: readonly Vec2[];
  readonly span: number;
  readonly spins: boolean;
  readonly traverses: boolean;
}

function distanceTo(skill: SkillDef): number {
  const { delivery } = skill;
  if (skill.leap !== null) return Math.min(REHEARSAL.distant, skill.leap.distance + skill.leap.stopShort);
  if (skill.press?.type === 'travel') return REHEARSAL.distant;
  if (delivery.type === 'dash') return delivery.distance;
  if (delivery.type === 'arc') return Math.min(REHEARSAL.contact, delivery.reach);
  if (delivery.type === 'nova') return Math.min(REHEARSAL.contact, delivery.radius);
  if (delivery.type === 'area') {
    if (delivery.length > 0) return delivery.range + Math.min(delivery.length / 2, REHEARSAL.distant / 2);
    if (delivery.anchor === 'caster') return Math.min(REHEARSAL.contact, delivery.radius);
  }
  return 'range' in delivery ? Math.min(REHEARSAL.distant, delivery.range * REHEARSAL.edge) : REHEARSAL.distant;
}

export function rehearse(skill: SkillDef, attackSpeed: number = 1, landing?: ReadonlyVec2): Rehearsal {
  const { press, delivery } = skill;
  const speed: number = skill.scalesWithAttackSpeed ? attackSpeed : 1;
  const minimum: number = delivery.type === 'dash' ? delivery.duration : press?.type === 'travel' ? 0 : skill.windup / speed;
  const windup: number = press?.type === 'charge' ? Math.max(minimum, press.max * REHEARSAL.charge) : minimum;
  const release: number = windup + (press?.type === 'channel' || press?.type === 'travel' ? Math.min(REHEARSAL.channel, press.max) : 0);
  const spins: boolean = press?.type === 'channel' && glidesWith(press);
  const gap: number = Math.max(REHEARSAL.near, distanceTo(skill));
  const traverses: boolean = delivery.type === 'dash' || delivery.type === 'blink' || press?.type === 'travel';
  const start: ReadonlyVec2 | undefined = traverses ? landing : undefined;
  const angle: number = start !== undefined ? facingOf({ x: REHEARSAL.mid - start.x, z: REHEARSAL.mid - start.z })
    : gap > REHEARSAL.contact ? REHEARSAL.aimAngle : REHEARSAL.stanceAngle;
  const { x, z } = directionOf(angle);
  const origin: Vec2 = start !== undefined ? { ...start } : { x: REHEARSAL.mid - x * gap / 2, z: REHEARSAL.mid - z * gap / 2 };
  const aim: Vec2 = { x: x * gap, z: z * gap };
  const at = (along: number, across: number): Vec2 => ({ x: origin.x + x * along + z * across, z: origin.z + z * along - x * across });
  const radial: boolean = delivery.type === 'nova' || (delivery.type === 'area' && delivery.anchor === 'caster' && delivery.length === 0);
  const lane: boolean = delivery.type === 'beam' || (delivery.type === 'area' && delivery.length > 0);
  const primary: Vec2 = traverses ? at(gap - REHEARSAL.near, 0) : at(gap, 0);
  const places: Vec2[] = [primary];
  if (radial && !traverses && skill.leap === null) {
    for (const offset of [REHEARSAL.rear, REHEARSAL.side]) places.push({ x: origin.x + offset.x, z: origin.z + offset.z });
  } else if (lane) {
    places.push(at(gap - REHEARSAL.gap, REHEARSAL.stagger), at(gap + REHEARSAL.gap, -REHEARSAL.stagger));
  } else if (gap <= REHEARSAL.contact) {
    places.push(at(gap - REHEARSAL.close.back, REHEARSAL.gap), at(gap + REHEARSAL.close.front, -REHEARSAL.flank));
  } else {
    places.push(at(gap - REHEARSAL.spread, REHEARSAL.flank), at(gap + REHEARSAL.spread, -REHEARSAL.flank));
  }
  const linger: number = delivery.type === 'summon' ? REHEARSAL.summon : delivery.type === 'area' ? Math.min(delivery.duration, REHEARSAL.area) : 0;
  const cycle: number = Math.max(release + skill.recovery / speed, windup + linger, windup + skill.echo) + REHEARSAL.rest;
  return { skill, windup, release, angle, origin, aim, spots: places, span: gap, spins, traverses, cycle };
}
