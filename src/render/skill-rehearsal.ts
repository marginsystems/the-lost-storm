import type { SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { directionOf } from '../../sim/math.ts';
import { glidesWith } from '../../sim/world/momentum.ts';
import { turnRate } from '../../sim/world/skills.ts';
import type { ActionState, PlayerState } from '../../sim/world/types.ts';
import { easeInOut } from './motion-blend.ts';

export const REHEARSAL = {
  start: 0.14,
  pace: 0.68,
  step: 1 / 20,
  rest: 0.9,
  charge: 0.65,
  channel: 1.75,
  area: 1.55,
  castAngle: 1.26,
  stanceAngle: 0.54,
  move: 1.08,
  aim: 1.25,
  turn: 0.34,
  spinStride: 0.69,
  spinPower: 0.54,
  stillChannel: 0.56,
  stillImpact: 0.06,
} as const;

export interface Rehearsal {
  readonly skill: SkillDef;
  readonly windup: number;
  readonly release: number;
  readonly finish: number;
  readonly cycle: number;
  readonly angle: number;
  readonly origin: number;
  readonly moves: boolean;
  readonly spins: boolean;
}

export function stillTime(plan: Rehearsal): number {
  const held: number = plan.release - plan.windup;
  const after: number = held > 0 ? Math.min(held / 2, REHEARSAL.stillChannel) : REHEARSAL.stillImpact;
  return plan.windup + after;
}

export function rehearse(skill: SkillDef): Rehearsal {
  const { press, delivery } = skill;
  const windup: number = skill.windup + (press?.type === 'charge' ? press.max * REHEARSAL.charge : 0);
  const release: number = windup + (press?.type === 'channel' || press?.type === 'travel' ? Math.min(REHEARSAL.channel, press.max) : 0);
  const finish: number = release + skill.recovery;
  const spins: boolean = press?.type === 'channel' && glidesWith(press);
  const moves: boolean = delivery.type === 'dash' || delivery.type === 'blink' || press?.type === 'travel';
  const aims: boolean = delivery.type === 'projectile' || delivery.type === 'beam' || delivery.type === 'chain' || (delivery.type === 'area' && delivery.anchor === 'ground') || skill.trail?.from === 'aim';
  const angle: number = aims || moves ? REHEARSAL.castAngle : REHEARSAL.stanceAngle;
  const origin: number = moves ? -REHEARSAL.move : aims ? -REHEARSAL.aim : 0;
  const linger: number = delivery.type === 'area' || delivery.type === 'summon' ? REHEARSAL.area : 0;
  const cycle: number = Math.max(finish, windup + linger, windup + skill.echo) + REHEARSAL.rest;
  return { skill, windup, release, finish, cycle, angle, origin, moves, spins };
}

export function rehearsalHero(player: PlayerState): PlayerState {
  return {
    ...player,
    pos: { x: 0, z: 0 },
    action: null,
    momentum: { value: 0, quiet: 0, skill: null },
    powers: { buffs: [], empowers: [], cooldowns: {}, counts: {}, stances: [] },
    invulnerable: 0,
    tempo: 1,
    tempoTime: 0,
    moving: false,
    alive: true,
    deadTime: 0,
    gait: 0,
    motion: 'still',
  };
}

function travel(plan: Rehearsal, elapsed: number): number {
  if (plan.skill.delivery.type === 'blink') return elapsed >= plan.windup ? 1 : 0;
  return easeInOut(elapsed / Math.max(REHEARSAL.step, plan.release));
}

export function previewAction(plan: Rehearsal, hero: PlayerState, elapsed: number, side: number, dt: number): ActionState | null {
  const { skill, windup, release, finish, origin, spins, moves } = plan;
  const active: boolean = elapsed >= 0 && elapsed < finish;
  const holding: boolean = elapsed >= windup && elapsed < release;
  const share: number = travel(plan, elapsed);
  const face: number = moves && elapsed > finish ? 1 - 2 * easeInOut((elapsed - finish) / REHEARSAL.turn) : 1;
  hero.facing = plan.angle * side * face;
  hero.pos.x = side * (moves ? origin * (1 - 2 * share) : spins ? REHEARSAL.spinStride * Math.sin(share * Math.PI * 2) : origin);
  hero.moving = spins && holding;
  hero.momentum.skill = spins ? skill.id : null;
  hero.momentum.value = spins && active ? (skill.momentum?.cap ?? 0) * REHEARSAL.spinPower * share : 0;
  const dash: boolean = skill.delivery.type === 'dash' && elapsed >= 0 && elapsed < skill.delivery.duration;
  hero.motion = dash ? 'dash' : 'still';
  hero.invulnerable = dash ? dt : 0;
  if (!active) return null;
  const direction: Vec2 = directionOf(hero.facing);
  const action: ActionState = {
    skill, windup, recovery: skill.recovery, elapsed,
    phase: elapsed < windup ? 'windup' : holding ? 'channel' : 'recovery',
    timeLeft: (elapsed < windup ? windup : holding ? release : finish) - elapsed,
    turned: hero.action?.turned ?? 0,
    direction, target: null, travelLeft: skill.delivery.type === 'dash' ? Math.max(0, skill.delivery.duration - elapsed) : 0,
    travelSpeed: 0, slot: null, goal: null, steeredAt: 0,
  };
  action.turned += turnRate(hero, action) * Math.min(elapsed, dt);
  return action;
}
