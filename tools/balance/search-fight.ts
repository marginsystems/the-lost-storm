import { flaskCommands } from '../../sim/bot-plan.ts';
import { arenaPlan } from '../../sim/rl/demo.ts';
import { evadeSlam, rangedPacks } from './encounters.ts';
import type { Content } from '../../sim/content/types.ts';
import { distance, normalize } from '../../sim/math.ts';
import { emptyArena, spawnSpot } from '../../sim/rl/arena.ts';
import { BUILD } from '../../sim/rl/build.ts';
import { readyBuild } from '../../sim/rl/build-hero.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { refillHero } from '../../sim/world/bench-hero.ts';
import { refreshPlayer } from '../../sim/world/character.ts';
import { spawnPackNear } from '../../sim/world/monsters.ts';
import { blockedReason } from '../../sim/world/skills.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { Command, MonsterState, PlayerState } from '../../sim/world/types.ts';
import type { Candidate } from './search-build.ts';

export type Policy = 'rotation' | 'primary' | 'kite' | 'kiteRotation' | 'sustain';

export const POLICIES: readonly Policy[] = ['rotation', 'primary', 'kite', 'kiteRotation', 'sustain'];

export const ENCOUNTERS = ['boss', 'ranged'] as const;
export type Encounter = typeof ENCOUNTERS[number];

export interface Fight {
  readonly policy: Policy;
  readonly monster: string;
  readonly seed: number;
  readonly clear: boolean;
  readonly seconds: number;
  readonly remainingLife: number;
  readonly incoming: number;
  readonly enemyCasts: number;
  readonly flaskUses: number;
  readonly mana: number;
  readonly damage: number;
  readonly targetLife: number;
  readonly rate: number;
  readonly casts: readonly string[];
  readonly score: number;
}

const TRIAL = { seconds: 8, rangedSeconds: 20, bossSeconds: 60, near: 2, fps: 30, decide: 4, hold: 36, retreat: 5, cycle: 8, survival: 0.25 } as const;

const TARGETS = {
  single: { monster: 'unfinished_colossus', count: 1 },
  pack: { monster: 'unfinished_brute', count: 6 },
  boss: { monster: 'first_to_stop', count: 1 },
  ranged: { monster: 'storm_drake', count: 6 },
} as const;

function attack(hero: PlayerState, target: MonsterState, turn: number, policy: Policy): Command[] {
  const commands: Command[] = [];
  for (const slot of hero.held) commands.push({ type: 'hold', slot, down: false });
  if ((policy === 'kite' || policy === 'kiteRotation') && turn % TRIAL.cycle === 0) {
    const roll = hero.skills[BUILD.rollSlot];
    if (roll !== undefined && roll !== null && blockedReason(hero, roll) === null) {
      const away = normalize({ x: hero.pos.x - target.pos.x, z: hero.pos.z - target.pos.z }, { x: -1, z: 0 });
      const aim = { x: hero.pos.x + away.x * TRIAL.retreat, z: hero.pos.z + away.z * TRIAL.retreat };
      commands.push({ type: 'skill', slot: BUILD.rollSlot, aim, targetId: null });
      return commands;
    }
  }
  for (let step = 0; step < BUILD.rollSlot; step += 1) {
    const slot: number = policy === 'rotation' || policy === 'kiteRotation' ? (turn + step + 1) % BUILD.rollSlot : BUILD.basicSlot;
    const skill = hero.skills[slot];
    if (skill === null || skill === undefined || blockedReason(hero, skill) !== null) continue;
    if (skill.press !== null) commands.push({ type: 'hold', slot, down: true });
    commands.push({ type: 'skill', slot, aim: { ...target.pos }, targetId: target.id });
    break;
  }
  return commands;
}

export function progressRate(fraction: number, clear: boolean, seconds: number, secondsLimit: number = TRIAL.seconds): number {
  return fraction / (clear ? seconds : secondsLimit);
}

export function combatScore(rate: number, secondsLimit: number, remainingLife: number): number {
  return Math.log1p(rate * secondsLimit) * (1 + TRIAL.survival * remainingLife);
}

export function fight(content: Content, level: number, candidate: Candidate, seed: number, pack: boolean, policy: Policy, encounter?: Encounter): Fight {
  const world = emptyArena(content, seed, level);
  readyBuild(world, candidate.build, DUEL_KIT, seed, level);
  const hero = world.player;
  hero.equipped = { ...candidate.gear };
  refreshPlayer(world);
  refillHero(world);
  const supplies = encounter === 'boss' ? arenaPlan(world) : null;
  if (supplies !== null) world.zone = { ...world.zone, waypoint: null };
  const secondsLimit: number = encounter === undefined ? TRIAL.seconds : encounter === 'boss' ? TRIAL.bossSeconds : TRIAL.rangedSeconds;
  const { monster, count } = TARGETS[encounter ?? (pack ? 'pack' : 'single')];
  const foes = encounter === 'ranged' ? rangedPacks(world, monster, count)
    : spawnPackNear(world, monster, count, encounter === 'boss' ? spawnSpot(world, world.rng) : { x: hero.pos.x + TRIAL.near, z: hero.pos.z });
  if (foes.length !== count) throw new Error('Missing targets for ' + monster);
  for (const enemy of foes) {
    enemy.spawnTime = 0;
    enemy.aggro = true;
  }
  const life: number = foes.reduce((sum: number, enemy: MonsterState): number => sum + enemy.maxLife, 0);
  let frames: number = 0;
  let turn: number = 0;
  let heldAt: number = 0;
  const casts: string[] = [];
  let incoming: number = 0;
  let enemyCasts: number = 0;
  let flaskUses: number = 0;
  while (hero.alive && frames < secondsLimit * TRIAL.fps) {
    const target = foes.filter((enemy: MonsterState): boolean => enemy.alive).toSorted((a: MonsterState, b: MonsterState): number => distance(a.pos, hero.pos) - distance(b.pos, hero.pos))[0];
    if (target === undefined) break;
    let commands: Command[] = [];
    if (hero.action === null && hero.pivot === null && hero.intent.type !== 'attack') {
      commands = attack(hero, target, turn, policy);
    } else if (hero.action !== null && hero.held.length > 0 && frames % TRIAL.decide === 0) {
      const sustained: boolean = policy === 'sustain' && hero.action.skill.press?.type === 'channel' && hero.action.skill.momentum !== null;
      commands = !sustained && frames - heldAt >= TRIAL.hold
        ? hero.held.map((slot: number): Command => ({ type: 'hold', slot, down: false }))
        : [{ type: 'steer', aim: { ...target.pos } }];
    }
    const evasion = supplies === null ? null : evadeSlam(world, target, commands);
    if (evasion !== null) commands = evasion;
    if (supplies !== null) commands.push(...flaskCommands(world, supplies));
    let started: boolean = false;
    for (const event of stepWorld(world, commands, 1 / TRIAL.fps)) {
      if (event.type === 'damage' && event.targetId === hero.id) incoming += (event.dealt ?? event.amount) / hero.maxLife;
      if (event.type === 'skill_start' && foes.some((enemy: MonsterState): boolean => enemy.id === event.actorId)) enemyCasts += 1;
      if (event.type === 'flask_used') flaskUses += 1;
      if (event.type === 'skill_start' && event.actorId === hero.id) {
        casts.push(event.skill.name);
        started = true;
      }
    }
    if (started) heldAt = frames;
    if (started || (evasion === null && hero.pivot === null && hero.intent.type !== 'attack' && commands.some((command: Command): boolean => command.type === 'skill'))) turn += 1;
    frames += 1;
  }
  const clear: boolean = foes.every((enemy: MonsterState): boolean => !enemy.alive);
  const damage: number = life - foes.reduce((sum: number, enemy: MonsterState): number => sum + Math.max(0, enemy.life), 0);
  const seconds: number = frames / TRIAL.fps;
  const remainingLife: number = hero.alive ? hero.life / hero.maxLife : 0;
  const rate: number = progressRate(damage / life, clear, seconds, secondsLimit);
  const score: number = combatScore(rate, secondsLimit, remainingLife);
  if (![score, hero.mana, damage, remainingLife, life, rate].every(Number.isFinite)) throw new Error('Invalid combat result for ' + JSON.stringify(candidate));
  return { policy, monster, seed, clear, seconds, remainingLife, incoming, enemyCasts, flaskUses, mana: hero.mana, damage, targetLife: life, rate, casts, score };
}
