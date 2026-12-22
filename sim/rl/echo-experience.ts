import { teamDefeat, teamHit, teamHurt } from './echo-team.ts';
import { lineOfSight } from '../nav/grid.ts';
import type { Companion } from '../company.ts';
import type { SkillDef, WeaponKind } from '../content/types.ts';
import { clamp, distance, type ReadonlyVec2 } from '../math.ts';
import type { Actor, MonsterState, Offence, PlayerState, World } from '../world/types.ts';
import { learnTactics, type Tactics } from './echo-memory.ts';

const EXPERIENCE = {
  travel: 1.5, recent: 3, close: 5, cohesion: 4, baseline: 0.35, finish: 0.25, contribution: 0.65, harm: 2, maxPenalty: 0.5, partial: 0.25, phases: 2,
} as const;

interface Attempt {
  readonly action: Tactics;
  readonly firstPosition: ReadonlyVec2;
  harm: number;
  last: number;
  moved: boolean;
  damage: number;
  finished: boolean;
}

interface Encounter {
  readonly attempts: Map<Companion, Map<WeaponKind, Attempt>>;
  attacks: number;
  proximity: number;
  hurt: boolean;
  phases: number;
  defeated: boolean;
}

interface Focus {
  readonly target: MonsterState;
  readonly time: number;
}

const encounters = new WeakMap<MonsterState, WeakMap<PlayerState, Encounter>>();
const focus = new WeakMap<PlayerState, Focus>();
const weapons = new WeakMap<SkillDef, WeaponKind>();

export function rememberWeapon(attack: SkillDef, kind: WeaponKind): void {
  weapons.set(attack, kind);
}

function encounter(foe: MonsterState, hero: PlayerState): Encounter {
  const participants = encounters.get(foe) ?? new WeakMap<PlayerState, Encounter>();
  if (!encounters.has(foe)) encounters.set(foe, participants);
  const prior = participants.get(hero);
  if (prior !== undefined) return prior;
  const record: Encounter = { attempts: new Map(), attacks: 0, proximity: 0, hurt: false, phases: 0, defeated: false };
  participants.set(hero, record);
  return record;
}

function proximity(gap: number): number {
  return clamp(1 - gap / EXPERIENCE.close, -1, 1);
}

export function focusedEnemy(hero: PlayerState, time: number): number | null {
  if (hero.intent.type === 'attack') return hero.intent.targetId;
  const recent = focus.get(hero);
  return recent !== undefined && recent.target.alive && time - recent.time <= EXPERIENCE.recent ? recent.target.id : null;
}

export function tactics(heroGap: number, heroDistance: number, gap: number, reach: number, flank: number, focused: boolean): Tactics {
  return {
    focus: Number(focused), guard: proximity(heroGap),
    near: clamp(1 - heroDistance / EXPERIENCE.cohesion, -1, 1),
    reach: reach > 0 && gap <= reach ? clamp(2 * gap / reach - 1, -1, 1) : 0, flank: 2 * flank - 1,
  };
}

function participation(hero: PlayerState, foe: MonsterState, from: ReadonlyVec2, skill: SkillDef, together: boolean): Tactics {
  const gap = distance(foe.pos, from);
  const heroGap = distance(hero.pos, foe.pos);
  const heroDistance = distance(from, hero.pos);
  const cosine = (gap * gap + heroGap * heroGap - heroDistance * heroDistance) / Math.max(Number.EPSILON, 2 * gap * heroGap);
  return tactics(heroGap, heroDistance, Math.max(0, gap - foe.radius), skill.engageRange, Math.acos(clamp(cosine, -1, 1)) / Math.PI, together);
}

export function observeCombat(world: World, source: Actor | null, target: Actor, offence: Offence, skill: SkillDef, dealt: number): void {
  if (dealt <= 0 || world.setAside !== null) return;
  if (source?.kind === 'monster' && target.kind === 'player') {
    if (world.minions.length === 0 && !encounters.has(source)) return;
    const record = encounter(source, target);
    record.hurt = true;
    teamHurt(world, source, target, dealt);
    for (const fighter of world.minions) {
      const style = fighter.technique;
      if (fighter.ownerId !== target.id || fighter.companyHome === undefined || style === undefined ||
          fighter.age < fighter.def.rise || fighter.timeLeft <= 0 || fighter.cooldown > 0 || (fighter.actionLeft ?? 0) > 0) continue;
      const ally = target.company[fighter.member];
      const attempt = ally === undefined ? undefined : record.attempts.get(ally)?.get(style.kind);
      if (attempt === undefined || world.time - attempt.last > EXPERIENCE.recent ||
          distance(fighter.pos, source.pos) > style.reach + source.radius || !lineOfSight(world.grid, fighter.pos, source.pos)) continue;
      attempt.harm += dealt / Math.max(1, target.maxLife);
    }
    return;
  }
  if (source?.kind !== 'player' || target.kind !== 'monster') return;
  const member = offence.companion;
  if (member === undefined) {
    if (world.minions.length === 0 && !encounters.has(target)) return;
    const record = encounter(target, source);
    record.attacks += 1;
    record.proximity += proximity(distance(offence.from ?? source.pos, target.pos));
    focus.set(source, { target, time: world.time });
    return;
  }
  const kind = weapons.get(skill);
  if (kind === undefined || offence.from === undefined) return;
  const record = encounter(target, source);
  teamHit(world, source, target, member, offence.from, dealt);
  const attempts = record.attempts.get(member) ?? new Map<WeaponKind, Attempt>();
  record.attempts.set(member, attempts);
  const action = participation(source, target, offence.from, skill, focusedEnemy(source, world.time) === target.id);
  const attempt = attempts.get(kind);
  if (attempt !== undefined) {
    const weight = dealt / (attempt.damage + dealt);
    const prior = attempt.action;
    prior.focus += weight * (action.focus - prior.focus);
    prior.guard += weight * (action.guard - prior.guard);
    prior.near += weight * (action.near - prior.near);
    prior.reach += weight * (action.reach - prior.reach);
    prior.flank += weight * (action.flank - prior.flank);
    if (distance(source.pos, attempt.firstPosition) >= EXPERIENCE.travel) attempt.moved = true;
    attempt.finished = target.life <= 0;
    attempt.last = world.time;
    attempt.damage += dealt;
    return;
  }
  attempts.set(kind, { action, last: world.time, harm: 0, firstPosition: { ...source.pos }, moved: false, damage: dealt, finished: target.life <= 0 });
}

export function finishEncounter(foe: MonsterState, hero: PlayerState, member: Companion, finished: boolean): void {
  const record = encounters.get(foe)?.get(hero);
  if (record === undefined) return;
  const attempts = record.attempts.get(member);
  if (attempts === undefined) return;
  record.attempts.delete(member);
  const guard = record.attacks > 0 ? record.proximity / record.attacks : undefined;
  let strongest = 0;
  for (const attempt of attempts.values()) strongest = Math.max(strongest, attempt.damage);
  let observed = false;
  for (const [kind, attempt] of attempts) {
    if (guard === undefined && !record.hurt && !attempt.moved) continue;
    const share = attempt.damage / Math.max(1, foe.maxLife);
    const reward = EXPERIENCE.baseline + EXPERIENCE.contribution * share + (finished && attempt.finished ? EXPERIENCE.finish : 0);
    const sample = !observed && attempt.damage === strongest;
    member.memory = learnTactics(member.memory, kind, attempt.action, clamp(reward - penalty(attempt), -1, 1), sample ? guard : undefined);
    if (sample) observed = true;
  }
}

function penalty(attempt: Attempt): number {
  return Math.min(EXPERIENCE.maxPenalty, EXPERIENCE.harm * attempt.harm);
}

function partialLesson(world: World, record: Encounter, defeated: boolean): void {
  for (const [member, attempts] of record.attempts) {
    let best: [WeaponKind, Attempt] | undefined;
    for (const entry of attempts) {
      const attempt = entry[1];
      if (world.time - attempt.last > EXPERIENCE.recent || (!record.hurt && record.attacks === 0 && !attempt.moved)) continue;
      if (best === undefined || attempt.damage > best[1].damage) best = entry;
    }
    if (best === undefined) continue;
    const [kind, attempt] = best;
    const reward = (defeated ? EXPERIENCE.baseline / 2 : EXPERIENCE.baseline) - penalty(attempt);
    member.memory = learnTactics(member.memory, kind, attempt.action, reward, undefined, EXPERIENCE.partial);
    attempts.delete(kind);
    if (attempts.size === 0) record.attempts.delete(member);
  }
  if (record.attempts.size === 0) resetEncounter(record);
}

function resetEncounter(record: Encounter): void {
  record.attempts.clear();
  record.hurt = false;
  record.attacks = 0;
  record.proximity = 0;
}

export function phaseLesson(world: World, foe: MonsterState, hero: PlayerState): void {
  const record = encounters.get(foe)?.get(hero);
  if (world.setAside !== null || !hero.alive || !foe.alive || foe.life <= 0 || record === undefined || record.phases >= EXPERIENCE.phases) return;
  record.phases += 1;
  partialLesson(world, record, false);
}

export function defeatLesson(world: World, hero: PlayerState, sourceId: number | null): void {
  if (world.setAside !== null || sourceId === null) return;
  const foe = world.monsters.find((monster: MonsterState): boolean => monster.id === sourceId);
  if (foe === undefined) return;
  teamDefeat(world, foe, hero);
  const record = encounters.get(foe)?.get(hero);
  if (record === undefined) return;
  if (!record.defeated && record.attempts.size > 0) {
    record.defeated = true;
    partialLesson(world, record, true);
  }
  resetEncounter(record);
}
