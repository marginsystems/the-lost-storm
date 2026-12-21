import type { Companion } from '../company.ts';
import type { SkillDef, WeaponKind } from '../content/types.ts';
import { clamp, distance, type ReadonlyVec2 } from '../math.ts';
import type { Actor, MonsterState, Offence, PlayerState, World } from '../world/types.ts';
import { learnTactics, type Tactics } from './echo-memory.ts';

const EXPERIENCE = {
  travel: 1.5, recent: 3, close: 5, cohesion: 4, baseline: 0.35, finish: 0.25, contribution: 0.65, harm: 4,
} as const;

interface Attempt {
  readonly action: Tactics;
  readonly firstPosition: ReadonlyVec2;
  moved: boolean;
  damage: number;
  finished: boolean;
}

interface Encounter {
  readonly attempts: Map<Companion, Map<WeaponKind, Attempt>>;
  attacks: number;
  proximity: number;
  lost: number;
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
  const record: Encounter = { attempts: new Map(), attacks: 0, proximity: 0, lost: 0 };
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
    reach: clamp(2 * gap / reach - 1, -1, 1), flank: 2 * flank - 1,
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
    encounter(source, target).lost += dealt / Math.max(1, target.maxLife);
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
    attempt.damage += dealt;
    return;
  }
  attempts.set(kind, { action, firstPosition: { ...source.pos }, moved: false, damage: dealt, finished: target.life <= 0 });
}

export function finishEncounter(foe: MonsterState, hero: PlayerState, member: Companion, finished: boolean): void {
  const record = encounters.get(foe)?.get(hero);
  if (record === undefined) return;
  const attempts = record.attempts.get(member);
  if (attempts === undefined) return;
  record.attempts.delete(member);
  for (const [kind, attempt] of attempts) {
    if (record.attacks === 0 && record.lost === 0 && !attempt.moved) continue;
    const { action } = attempt;
    if (record.attacks > 0) {
      action.guard = record.proximity / record.attacks;
      action.focus = (1 + action.focus) / 2;
    }
    const share = attempt.damage / Math.max(1, foe.maxLife);
    const reward = EXPERIENCE.baseline + EXPERIENCE.contribution * share + (finished && attempt.finished ? EXPERIENCE.finish : 0) - EXPERIENCE.harm * record.lost;
    member.memory = learnTactics(member.memory, kind, action, clamp(reward, -1, 1));
  }
}
