import type { Companion } from '../company.ts';
import { isFields } from '../content/read.ts';
import { clamp, distance, type ReadonlyVec2 } from '../math.ts';
import { sameFloor } from '../world/floors.ts';
import type { MinionState } from '../world/minion-types.ts';
import type { Actor, MonsterState, PlayerState, World } from '../world/types.ts';
import { ECHO_POLICY } from './echo-contract.ts';

const TEAM = {
  overlap: 2, recent: 4, danger: 0.25, rate: 0.16, history: 12, idLength: 128, max: 1000000,
  precision: 10000, pairing: 0.12, angle: 0.045, caution: 0.075, cap: 0.15,
} as const;

interface Partnership {
  readonly ally: string;
  readonly samples: number;
  readonly together: number;
  readonly apart: number;
  readonly angle: number;
}

export interface EchoEvent {
  readonly zone: string;
  readonly enemy: string;
  readonly result: 'victory' | 'narrow' | 'loss';
}

export interface TeamMemory {
  readonly pairs: readonly Partnership[];
  readonly events: readonly EchoEvent[];
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= TEAM.idLength;
}

function valid(value: unknown): value is number {
  return typeof value === 'number' && Math.abs(value) <= 1;
}

export function readTeam(raw: unknown, self: string): TeamMemory | undefined {
  if (!isFields(raw)) return undefined;
  const pairs: Partnership[] = [];
  const events: EchoEvent[] = [];
  const rows: unknown = raw['pairs'];
  const history: unknown = raw['events'];
  if (Array.isArray(rows)) {
    for (const row of rows.slice(0, ECHO_POLICY.heads.length - 1)) {
      if (!isFields(row)) continue;
      const { ally, samples, together, apart, angle } = row;
      if (!identifier(ally) || ally === self || !ECHO_POLICY.heads.some((id: string): boolean => id === ally) || pairs.some((pair: Partnership): boolean => pair.ally === ally)) continue;
      if (typeof samples !== 'number' || !Number.isSafeInteger(samples) || samples < 1 || samples > TEAM.max) continue;
      if (valid(together) && valid(apart) && valid(angle)) pairs.push({ ally, samples, together, apart, angle });
    }
  }
  if (Array.isArray(history)) {
    for (const event of history.slice(0, TEAM.history)) {
      if (!isFields(event)) continue;
      const { zone, enemy, result } = event;
      if (identifier(zone) && identifier(enemy) && (result === 'victory' || result === 'narrow' || result === 'loss')) events.push({ zone, enemy, result });
    }
  }
  return pairs.length + events.length === 0 ? undefined : { pairs, events };
}

interface Formation {
  together: number;
  apart: number;
  angle: number;
}

interface Participant {
  readonly partners: Map<string, Formation>;
  last: number;
  damage: number;
  narrow: boolean;
  hurt: number;
}

interface Battle {
  readonly zone: string;
  readonly members: Map<Companion, Participant>;
  lost: boolean;
}

interface Contact {
  readonly foe: MonsterState;
  readonly from: ReadonlyVec2;
  readonly participant: Participant;
  readonly battle: Battle;
}

const battles = new WeakMap<MonsterState, WeakMap<PlayerState, Battle>>();
const contacts = new WeakMap<PlayerState, Map<Companion, Contact>>();

function crossfire(a: ReadonlyVec2, b: ReadonlyVec2, target: ReadonlyVec2): number {
  const scale = distance(a, target) * distance(b, target);
  if (scale === 0) return 0;
  return clamp(-((a.x - target.x) * (b.x - target.x) + (a.z - target.z) * (b.z - target.z)) / scale, -1, 1);
}

function recordPair(participant: Participant, ally: string, same: boolean, angle: number): void {
  const pair = participant.partners.get(ally) ?? { together: 0, apart: 0, angle: 0 };
  if (same) {
    pair.together += 1;
    pair.angle += angle;
  } else pair.apart += 1;
  participant.partners.set(ally, pair);
}

export function teamHit(world: World, hero: PlayerState, foe: MonsterState, member: Companion, from: ReadonlyVec2, dealt: number): void {
  if (!hero.alive || !hero.company.includes(member)) return;
  const players = battles.get(foe) ?? new WeakMap<PlayerState, Battle>();
  battles.set(foe, players);
  const battle: Battle = players.get(hero) ?? { zone: world.zone.id, members: new Map(), lost: false };
  players.set(hero, battle);
  const participant: Participant = battle.members.get(member) ?? { partners: new Map(), last: world.time, damage: 0, narrow: false, hurt: 0 };
  participant.last = world.time;
  participant.damage += dealt;
  battle.members.set(member, participant);
  const recent = contacts.get(hero) ?? new Map<Companion, Contact>();
  contacts.set(hero, recent);
  for (const [ally, other] of recent) {
    const age = world.time - other.participant.last;
    if (age < 0 || age > TEAM.overlap || !other.foe.alive || other.battle.zone !== battle.zone ||
        other.battle.members.get(ally) !== other.participant || !hero.company.includes(ally) || !sameFloor(world, foe.pos, other.foe.pos)) {
      recent.delete(ally);
      continue;
    }
    if (ally === member) continue;
    const same = other.foe === foe;
    const angle = same ? crossfire(from, other.from, foe.pos) : 0;
    recordPair(participant, ally.id, same, angle);
    recordPair(other.participant, member.id, same, angle);
  }
  recent.set(member, { foe, from: { ...from }, participant, battle });
}

export function teamHurt(world: World, foe: MonsterState, hero: PlayerState, dealt: number): void {
  const battle = battles.get(foe)?.get(hero);
  if (battle === undefined) return;
  for (const participant of battle.members.values()) {
    if (world.time - participant.last > TEAM.recent) continue;
    participant.hurt += dealt / Math.max(1, hero.maxLife);
    if (hero.life > 0 && hero.life <= hero.maxLife * TEAM.danger) participant.narrow = true;
  }
}

function update(value: number, outcome: number, weight: number): number {
  return Math.round((value + TEAM.rate * weight * (outcome - value)) * TEAM.precision) / TEAM.precision;
}

function learn(member: Companion, participant: Participant, score: number, event: EchoEvent | undefined): void {
  if (participant.partners.size === 0 && event === undefined) return;
  const pairs = [...(member.team?.pairs ?? [])];
  for (const [ally, link] of participant.partners) {
    const index = pairs.findIndex((pair: Partnership): boolean => pair.ally === ally);
    const prior = pairs[index];
    const total = link.together + link.apart;
    const next: Partnership = {
      ally, samples: Math.min(TEAM.max, (prior?.samples ?? 0) + 1),
      together: update(prior?.together ?? 0, score, link.together / total),
      apart: update(prior?.apart ?? 0, score, link.apart / total),
      angle: update(prior?.angle ?? 0, score * link.angle / Math.max(1, link.together), link.together / total),
    };
    if (index < 0) pairs.push(next);
    else pairs[index] = next;
  }
  const previous = member.team?.events ?? [];
  member.team = { pairs, events: event === undefined ? previous : [event, ...previous].slice(0, TEAM.history) };
}

export function teamVictory(foe: MonsterState, hero: PlayerState, member: Companion): void {
  const battle = battles.get(foe)?.get(hero);
  const participant = battle?.members.get(member);
  if (battle === undefined || participant === undefined) return;
  battle.members.delete(member);
  const prior = member.team === undefined ? undefined : recalledFight(member.team, battle.zone, foe.def.id);
  const event: EchoEvent | undefined = foe.def.boss !== null || participant.narrow || prior?.result === 'loss'
    ? { zone: battle.zone, enemy: foe.def.id, result: participant.narrow ? 'narrow' : 'victory' } : undefined;
  const share = participant.damage / Math.max(1, foe.maxLife);
  learn(member, participant, clamp(0.55 + share - participant.hurt, -1, 1), event);
}

export function teamDefeat(world: World, foe: MonsterState, hero: PlayerState): void {
  contacts.delete(hero);
  const battle = battles.get(foe)?.get(hero);
  if (battle === undefined) return;
  if (!battle.lost) {
    for (const [member, participant] of battle.members) {
      if (world.time - participant.last <= TEAM.recent) learn(member, participant, -1, { zone: battle.zone, enemy: foe.def.id, result: 'loss' });
    }
  }
  battle.lost = true;
  battle.members.clear();
}

export function recalledFight(team: TeamMemory, zone: string, enemy: string): EchoEvent | undefined {
  return team.events.find((event: EchoEvent): boolean => event.zone === zone && event.enemy === enemy);
}

export function teamScore(team: TeamMemory, world: World, allies: readonly MinionState[], target: Actor, point: ReadonlyVec2, threat: number, reachFraction: number): number {
  let support = 0;
  let partners = 0;
  for (const ally of allies) {
    if (ally.timeLeft <= 0 || ally.calledBy !== 'echo_company' || ally.targetId === null || ally.age < ally.def.rise) continue;
    const id = ECHO_POLICY.heads[ally.member];
    const pair = team.pairs.find((entry: Partnership): boolean => entry.ally === id);
    if (pair === undefined) continue;
    const same = ally.targetId === target.id;
    support += TEAM.pairing * (same ? pair.together : pair.apart);
    if (same) support += TEAM.angle * pair.angle * crossfire(point, ally.pos, target.pos);
    partners += 1;
  }
  const event = target.kind === 'monster' ? recalledFight(team, world.zone.id, target.def.id) : undefined;
  const risk = event?.result === 'loss' ? 1 : event?.result === 'narrow' ? 0.5 : 0;
  return clamp(support / Math.max(1, partners) + risk * TEAM.caution * (0.5 + threat + 0.5 * clamp(reachFraction, 0, 1)), -TEAM.cap, TEAM.cap);
}
