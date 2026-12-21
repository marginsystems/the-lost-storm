import { heroRig } from '../hero.ts';
import { minionWaypoint } from './minion-route.ts';
import { armCompany } from './company-combat.ts';
import { companyStats, type Companion, type CompanyStats } from '../company.ts';
import type { MinionDef, SummonDelivery } from '../content/minion-types.ts';
import type { SkillDef } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { directionOf, distance, facingOf, normalize } from '../math.ts';
import { isWalkable, moveWithCollision } from '../nav/grid.ts';
import { heldForm } from './character.ts';
import { findActor, offenceOf } from './combat.ts';
import { findHero } from './heroes.ts';
import { FORMATION, approach, regroup, separateMinions } from './minion-formation.ts';
import { HUNT, pilotFor } from './minion-pilot.ts';
import type { MinionOrder, MinionState } from './minion-types.ts';
import { angleBetween, turnToward } from './movement.ts';
import type { Actor, Offence, PlayerState, World } from './types.ts';

export const MINIONS = {
  turnRate: 16,
  aimTolerance: 0.12,
  step: 0.25,
  minStep: 0.05,
  minimumSpeed: 0.15,
} as const;

export type MinionStrike = (world: World, offence: Offence, skill: SkillDef, origin: ReadonlyVec2, direction: ReadonlyVec2, target: ReadonlyVec2) => number;

function ownedBy(world: World, ownerId: number, def: MinionDef): MinionState[] {
  return world.minions.filter((minion: MinionState): boolean => minion.ownerId === ownerId && minion.def.id === def.id && minion.timeLeft > 0);
}

function riseSpot(world: World, origin: ReadonlyVec2, facing: number, index: number, count: number, spread: number): Vec2 {
  const angle: number = facing + (2 * Math.PI * index) / count;
  const toward: Vec2 = directionOf(angle);
  const spot: Vec2 = { x: origin.x + toward.x * spread, z: origin.z + toward.z * spread };
  return isWalkable(world.grid, spot.x, spot.z) ? spot : { x: origin.x, z: origin.z };
}

function freeSlot(taken: readonly MinionState[], field: 'member' | 'slot'): number {
  const used: ReadonlySet<number> = new Set<number>(taken.map((minion: MinionState): number => minion[field]));
  let slot: number = 0;
  while (used.has(slot)) slot += 1;
  return slot;
}

function sendBack(world: World, minion: MinionState): void {
  if (minion.timeLeft <= 0) return;
  minion.timeLeft = 0;
  world.events.push({ type: 'minion_fade', minionId: minion.id, calledBy: minion.calledBy, pos: { x: minion.pos.x, z: minion.pos.z } });
}

export function callMinions(world: World, offence: Offence, skill: SkillDef, delivery: SummonDelivery, origin: ReadonlyVec2): number {
  const owner: PlayerState | null = findHero(world, offence.sourceId);
  const def: MinionDef | undefined = world.content.minions.get(delivery.minion);
  const base: SkillDef | undefined = def === undefined ? undefined : world.content.skills.get(def.attack);
  if (owner === null || def === undefined || base === undefined || !owner.alive) return 0;
  const attack: SkillDef = heldForm(world.content, owner, base);
  const count: number = Math.max(1, Math.round(delivery.count));
  const standing: MinionState[] = ownedBy(world, owner.id, def).toSorted((one: MinionState, other: MinionState): number => other.age - one.age);
  const returning: MinionState[] = delivery.companyHome !== undefined ? standing.filter((fighter: MinionState): boolean => fighter.calledBy === skill.form) : [];
  for (const fighter of returning) {
    fighter.lifetime = delivery.lifetime;
    fighter.timeLeft = delivery.lifetime;
  }
  const missing: number = Math.max(0, count - returning.length);
  if (missing === 0) return count;
  const over: number = standing.length + missing - delivery.limit;
  for (const minion of standing.filter((fighter: MinionState): boolean => fighter.companyHome === undefined).slice(0, Math.max(0, over))) sendBack(world, minion);
  const kept: MinionState[] = standing.filter((fighter: MinionState): boolean => fighter.timeLeft > 0);
  for (let index: number = 0; index < missing; index += 1) {
    const pos: Vec2 = riseSpot(world, origin, owner.facing, index, count, count === 1 ? 0 : delivery.spread);
    const minion: MinionState = {
      id: world.nextId,
      def,
      ownerId: owner.id,
      calledBy: skill.form,
      ...(delivery.companyHome === undefined ? {} : { companyHome: delivery.companyHome }),
      attack,
      member: freeSlot(kept.filter((other: MinionState): boolean => other.calledBy === skill.form), 'member'),
      slot: freeSlot(kept, 'slot'),
      lifetime: delivery.lifetime,
      pos,
      facing: owner.facing,
      moving: false,
      age: 0,
      timeLeft: delivery.lifetime,
      cooldown: def.rise,
      strikeLeft: 0,
      recalledAt: null,
      targetId: null,
    };
    world.nextId += 1;
    armCompany(world, minion, owner);
    world.minions.push(minion);
    kept.push(minion);
    world.events.push({ type: 'minion_rise', minionId: minion.id, pos: { x: pos.x, z: pos.z } });
  }
  return count;
}

function canStroll(world: World, minion: MinionState): boolean {
  if (world.zone.id !== minion.companyHome) return false;
  const rig = minion.def.look.rig ?? heroRig(world.content, findHero(world, minion.ownerId)?.hero ?? world.player.hero);
  return (world.content.rigs.get(rig)?.gaits.length ?? 0) > 1;
}

function walk(world: World, minion: MinionState, goal: ReadonlyVec2, dt: number): void {
  minion.moving = false;
  minion.strolling = false;
  const to = minion.companyHome === undefined ? goal : minionWaypoint(world, minion, goal);
  if (to === null) return;
  const gap: number = distance(minion.pos, to);
  if (gap < MINIONS.minStep) return;
  const heading: Vec2 = normalize({ x: to.x - minion.pos.x, z: to.z - minion.pos.z }, directionOf(minion.facing));
  const stroll = canStroll(world, minion) && minion.targetId === null && distance(minion.pos, goal) < HUNT.strollRange;
  minion.strolling = stroll;
  const travel: number = Math.min(gap, (stroll ? HUNT.stroll : minion.def.speed) * dt);
  let left: number = travel;
  while (left > 0) {
    const part: number = Math.min(left, MINIONS.step);
    moveWithCollision(world.grid, minion.pos, heading.x * part, heading.z * part);
    left -= part;
  }
  minion.moving = true;
  if (minion.companyHome === undefined) minion.facing = turnToward(minion.facing, facingOf(heading), MINIONS.turnRate * dt);
}

function land(world: World, minion: MinionState, strike: MinionStrike): void {
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (owner === null || !owner.alive) return;
  const target: Actor | null = minion.targetId === null ? null : findActor(world, minion.targetId);
  const aim: ReadonlyVec2 = target === null || !target.alive ? { x: minion.pos.x + directionOf(minion.facing).x, z: minion.pos.z + directionOf(minion.facing).z } : target.pos;
  const direction: Vec2 = normalize({ x: aim.x - minion.pos.x, z: aim.z - minion.pos.z }, directionOf(minion.facing));
  const offence: Offence = offenceOf(owner);
  const companion: Companion | undefined = minion.companyHome !== undefined ? owner.company[minion.member] : undefined;
  const stats: CompanyStats | null = companion === undefined ? null : companyStats(world.content, companion);
  const hit: Offence = companion === undefined || stats === null ? offence : {
    ...offence, companion, damagePercent: (1 + offence.damagePercent) * (1 + stats.damage) - 1,
    critChance: Math.min(1, offence.critChance + stats.crit),
  };
  strike(world, { ...hit, from: { x: minion.pos.x, z: minion.pos.z } }, minion.attack, minion.pos, direction, aim);
}

function aimAt(world: World, minion: MinionState, dt: number): boolean {
  const target: Actor | null = minion.targetId === null ? null : findActor(world, minion.targetId);
  if (target === null || !target.alive) return false;
  const facing: number = facingOf({ x: target.pos.x - minion.pos.x, z: target.pos.z - minion.pos.z });
  minion.facing = turnToward(minion.facing, facing, MINIONS.turnRate * dt);
  return Math.abs(angleBetween(minion.facing, facing)) <= MINIONS.aimTolerance;
}

function obey(world: World, minion: MinionState, order: MinionOrder, dt: number): void {
  switch (order.type) {
    case 'hold':
      minion.moving = false;
      minion.targetId = null;
      if (order.facing !== null) minion.facing = turnToward(minion.facing, order.facing, MINIONS.turnRate * dt);
      return;
    case 'move': {
      minion.targetId = order.targetId;
      const target: Actor | null = order.targetId === null ? null : findActor(world, order.targetId);
      walk(world, minion, target === null || order.direct === true ? order.to : approach(world, minion, target), dt);
      return;
    }
    case 'strike': {
      minion.targetId = order.targetId;
      minion.moving = false;
      const aimed: boolean = aimAt(world, minion, dt);
      if (minion.cooldown > 0 || (!aimed && minion.attack.delivery.type === 'projectile')) return;
      const companion: Companion | undefined = minion.companyHome !== undefined ? findHero(world, minion.ownerId)?.company[minion.member] : undefined;
      const speed: number = companion === undefined ? 0 : companyStats(world.content, companion).speed;
      const technique = minion.technique ?? minion.def;
      minion.cooldown = technique.attackEvery / (1 + speed);
      minion.strikeLeft = technique.windup;
      minion.actionLeft = technique.windup + minion.attack.recovery;
      world.events.push({ type: 'minion_strike', minionId: minion.id, targetId: order.targetId, skill: minion.attack, windup: technique.windup, pos: { x: minion.pos.x, z: minion.pos.z } });
      return;
    }
  }
}

function stepOne(world: World, minion: MinionState, dt: number, strike: MinionStrike): boolean {
  const wasStanding: boolean = minion.timeLeft > 0;
  minion.age += dt;
  if (minion.actionLeft !== undefined) minion.actionLeft = Math.max(0, minion.actionLeft - dt);
  const visiting: boolean = wasStanding && world.zone.id === minion.companyHome && minion.ownerId === world.player.id;
  if (!visiting) minion.timeLeft -= dt;
  minion.cooldown = Math.max(0, minion.cooldown - dt);
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (wasStanding && (owner === null || !owner.alive)) minion.timeLeft = 0;
  if (minion.timeLeft <= 0) {
    if (wasStanding) world.events.push({ type: 'minion_fade', minionId: minion.id, calledBy: minion.calledBy, pos: { x: minion.pos.x, z: minion.pos.z } });
    minion.moving = false;
    return minion.timeLeft > -minion.def.fade;
  }
  if (owner !== null) armCompany(world, minion, owner);
  if (owner !== null && distance(minion.pos, owner.pos) > Math.min(minion.def.leash, FORMATION.recall)) regroup(world, owner, minion);
  if (minion.age < minion.def.rise) return true;
  if (minion.strikeLeft > 0) {
    if (minion.attack.delivery.type === 'projectile' && !aimAt(world, minion, dt)) {
      minion.strikeLeft = 0;
      minion.actionLeft = 0;
      return true;
    }
    minion.strikeLeft -= dt;
    if (minion.strikeLeft <= 0) land(world, minion, strike);
    return true;
  }
  const thought: MinionOrder | null = world.minionBrain === null ? null : world.minionBrain(world, minion);
  obey(world, minion, thought ?? pilotFor(minion.def.pilot)(world, minion), dt);
  return true;
}

export function stepMinions(world: World, dt: number, strike: MinionStrike): void {
  if (world.minions.length === 0) return;
  const starts = new Map<MinionState, Vec2>();
  for (const fighter of world.minions) {
    if (fighter.companyHome !== undefined) starts.set(fighter, { ...fighter.pos });
  }
  world.minions = world.minions.filter((minion: MinionState): boolean => stepOne(world, minion, dt, strike));
  separateMinions(world);
  for (const fighter of world.minions) {
    const from = starts.get(fighter);
    if (from === undefined || fighter.timeLeft <= 0 || fighter.recalledAt === world.time || fighter.strikeLeft > 0) continue;
    const delta = { x: fighter.pos.x - from.x, z: fighter.pos.z - from.z };
    const moved = Math.hypot(delta.x, delta.z) > MINIONS.minimumSpeed * dt;
    if (moved) {
      if (!fighter.moving) fighter.strolling = false;
      fighter.facing = turnToward(fighter.facing, facingOf(delta), MINIONS.turnRate * dt);
      if (fighter.moving) fighter.actionLeft = 0;
    }
    fighter.moving = moved;
  }
}

export function minionShown(minion: MinionState): number {
  const rising: number = Math.min(1, minion.age / minion.def.rise);
  const fading: number = minion.timeLeft >= 0 ? 1 : Math.max(0, 1 + minion.timeLeft / minion.def.fade);
  return Math.min(rising, fading);
}
