import { COMPANY_CAST, type EchoCue, type EchoMember } from '../../sim/echo-lines.ts';
import { distance } from '../../sim/math.ts';
import { findActor } from '../../sim/world/combat.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { Actor, World } from '../../sim/world/types.ts';

export const COMPANY = {
  observations: 6, trend: 0.45, reflection: 45,
  read: 3,
  visitDelay: 12,
  quiet: 5.5,
  danger: 0.35,
  rare: 0.025,
  near: 3.5,
  reserve: 0.78,
  urgency: 1.6,
  interest: 0.67,
  surprise: 0.55,
  eagerness: 0.46,
  variation: 0.45,
  personal: 10,
  preference: 0.12,
  fresh: 1.5,
} as const;

interface Memory {
  target: number | null;
  turnUntil: number;
  recalled: number | null;
  worried: boolean;
  ready: number;
  last: EchoCue | null;
}

export interface Remark {
  readonly fighter: MinionState;
  readonly member: EchoMember;
  readonly cue: EchoCue;
  readonly score: number;
}

export type Listen = (world: World, strikes: ReadonlySet<number>) => Remark | null;

export function listenToCompany(random: () => number = Math.random): Listen {
  const trends = new Map<string, number>();
  let reflectAt: number = 0;
  const asked = new WeakSet<MinionState>();
  const minds: WeakMap<MinionState, Memory> = new WeakMap();
  let ready: number = 0;
  let previous: string | null = null;

  const consider = (world: World, fighter: MinionState, strike: boolean): Remark | null => {
    const member: EchoMember | undefined = COMPANY_CAST[fighter.member % COMPANY_CAST.length];
    if (fighter.calledBy !== 'echo_company' || member === undefined || fighter.ownerId !== world.player.id || fighter.timeLeft < COMPANY.read || fighter.age < fighter.def.rise) return null;
    const memory: Memory = minds.get(fighter) ?? { target: null, turnUntil: 0, recalled: null, worried: false, ready: 0, last: null };
    minds.set(fighter, memory);
    const worried: boolean = world.player.life <= world.player.maxLife * COMPANY.danger;
    if (!worried) memory.worried = false;
    if (fighter.targetId !== null && fighter.targetId !== memory.target) {
      if (memory.target !== null) memory.turnUntil = world.time + COMPANY.fresh;
      memory.target = fighter.targetId;
    }
    const habit = world.player.company[fighter.member]?.memory?.habit;
    const direction = habit !== undefined && habit.samples >= COMPANY.observations && Math.abs(habit.guard) >= COMPANY.trend ? Math.sign(habit.guard) : 0;
    const prior = trends.get(member.id);
    if (prior === undefined) trends.set(member.id, direction);
    const learned = prior !== undefined && direction !== 0 && direction !== prior;
    if (world.time < ready || world.time < memory.ready || (member.id === previous && world.time < ready + COMPANY.personal)) return null;
    const alarm: boolean = worried && !memory.worried;
    const returned: boolean = fighter.recalledAt !== null && fighter.recalledAt !== memory.recalled && world.time - fighter.recalledAt < COMPANY.fresh;
    const changed: boolean = fighter.targetId !== null && world.time < memory.turnUntil;
    if (world.zone.id === fighter.companyHome && !returned && !strike && !alarm && !changed) {
      if (fighter.moving || fighter.age < COMPANY.visitDelay || asked.has(fighter)) return null;
      return { fighter, member, cue: 'secret', score: COMPANY.urgency + random() };
    }
    if (learned && world.time >= reflectAt && !worried && !returned && !changed && world.zone.id !== fighter.companyHome) {
      return { fighter, member, cue: direction > 0 ? 'close' : 'far', score: COMPANY.interest + random() * COMPANY.variation };
    }
    if (!strike && !alarm && !returned && !changed) return null;
    const foe: Actor | null = fighter.targetId === null ? null : findActor(world, fighter.targetId);
    const protecting: boolean = foe !== null && foe.alive && distance(foe.pos, world.player.pos) <= COMPANY.near + foe.radius;
    const choice: number = random();
    const cue: EchoCue = worried && (alarm || protecting) ? 'guard' : returned ? 'return' : changed && protecting ? 'turn' : choice < COMPANY.rare && strike ? 'secret' : 'attack';
    if (cue === memory.last || (cue === 'attack' && !strike)) return null;
    const priorities: Record<typeof cue, number> = {
      guard: COMPANY.urgency + (protecting ? COMPANY.interest : 0),
      return: COMPANY.surprise,
      turn: COMPANY.interest,
      attack: COMPANY.eagerness,
      secret: COMPANY.urgency,
    };
    const score: number = priorities[cue] + (member.instinct === cue ? COMPANY.preference : 0) + choice * COMPANY.variation;
    return score > COMPANY.reserve ? { fighter, member, cue, score } : null;
  };

  return (world: World, strikes: ReadonlySet<number>): Remark | null => {
    let best: Remark | null = null;
    for (const fighter of world.minions) {
      const idea: Remark | null = consider(world, fighter, strikes.has(fighter.id));
      if (idea !== null && (best === null || idea.score > best.score)) best = idea;
    }
    if (best !== null) {
      for (const fighter of world.minions) {
        if (best.cue === 'secret' && fighter.companyHome === world.zone.id && fighter.ownerId === world.player.id) asked.add(fighter);
        const heard: Memory | undefined = minds.get(fighter);
        if (heard === undefined) continue;
        if (best.cue === 'guard') heard.worried = true;
        if (best.cue === 'return') heard.recalled = fighter.recalledAt;
        if (best.cue === 'turn') heard.turnUntil = 0;
      }
      const mind: Memory | undefined = minds.get(best.fighter);
      if (mind !== undefined) {
        mind.ready = world.time + COMPANY.personal;
        mind.last = best.cue;
      }
      if (best.cue === 'close' || best.cue === 'far') {
        reflectAt = world.time + COMPANY.reflection;
        const direction = best.cue === 'close' ? 1 : -1;
        for (const [index, ally] of world.player.company.entries()) {
          const habit = ally.memory?.habit;
          const member = COMPANY_CAST[index];
          if (member !== undefined && habit !== undefined && habit.samples >= COMPANY.observations && direction * habit.guard >= COMPANY.trend) trends.set(member.id, direction);
        }
      }
      previous = best.member.id;
      ready = world.time + COMPANY.quiet;
    }
    return best;
  };
}
