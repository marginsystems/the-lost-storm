import type { Content } from '../../sim/content/types.ts';
import { distance } from '../../sim/math.ts';
import { emptyArena } from '../../sim/rl/arena.ts';
import { readyBuild } from '../../sim/rl/build-hero.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { refillHero } from '../../sim/world/bench-hero.ts';
import { refreshPlayer } from '../../sim/world/character.ts';
import { spawnPackNear } from '../../sim/world/monsters.ts';
import { blockedReason } from '../../sim/world/skills.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { Command, MonsterState, PlayerState } from '../../sim/world/types.ts';
import type { Candidate } from './search-build.ts';

export interface Fight {
  readonly monster: string;
  readonly seed: number;
  readonly clear: boolean;
  readonly seconds: number;
  readonly remainingLife: number;
  readonly mana: number;
  readonly damage: number;
  readonly casts: readonly string[];
  readonly score: number;
}

const TRIAL = { seconds: 8, fps: 30, decide: 4, hold: 36, survival: 0.25 } as const;

function attack(hero: PlayerState, target: MonsterState, turn: number, basic: boolean): Command[] {
  const commands: Command[] = [];
  for (const slot of hero.held) commands.push({ type: 'hold', slot, down: false });
  for (let step = 0; step < 5; step += 1) {
    const slot: number = basic ? 0 : (turn + step + 1) % 5;
    const skill = hero.skills[slot];
    if (skill === null || skill === undefined || blockedReason(hero, skill) !== null) continue;
    if (skill.press !== null) commands.push({ type: 'hold', slot, down: true });
    commands.push({ type: 'skill', slot, aim: { ...target.pos }, targetId: target.id });
    break;
  }
  return commands;
}

export function fight(content: Content, level: number, candidate: Candidate, seed: number, pack: boolean, basic: boolean): Fight {
  const world = emptyArena(content, seed, level);
  readyBuild(world, candidate.build, DUEL_KIT, seed, level);
  const hero = world.player;
  hero.equipped = { ...candidate.gear };
  refreshPlayer(world);
  refillHero(world);
  const monster: string = pack ? 'unfinished_brute' : 'unfinished_colossus';
  const count: number = pack ? 6 : 1;
  const foes = spawnPackNear(world, monster, count, { x: hero.pos.x + 2, z: hero.pos.z });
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
  while (hero.alive && frames < TRIAL.seconds * TRIAL.fps) {
    const target = foes.filter((enemy: MonsterState): boolean => enemy.alive).toSorted((a: MonsterState, b: MonsterState): number => distance(a.pos, hero.pos) - distance(b.pos, hero.pos))[0];
    if (target === undefined) break;
    let commands: Command[] = [];
    if (frames % TRIAL.decide === 0) {
      if (hero.action === null) {
        commands = attack(hero, target, turn, basic);
        heldAt = frames;
      } else if (hero.held.length > 0) {
        commands = frames - heldAt >= TRIAL.hold
          ? hero.held.map((slot: number): Command => ({ type: 'hold', slot, down: false }))
          : [{ type: 'steer', aim: { ...target.pos } }];
      }
    }
    for (const event of stepWorld(world, commands, 1 / TRIAL.fps)) {
      if (event.type === 'skill_start' && event.actorId === hero.id) {
        casts.push(event.skill.name);
        turn += 1;
      }
    }
    frames += 1;
  }
  const clear: boolean = foes.every((enemy: MonsterState): boolean => !enemy.alive);
  const damage: number = life - foes.reduce((sum: number, enemy: MonsterState): number => sum + Math.max(0, enemy.life), 0);
  const seconds: number = frames / TRIAL.fps;
  const remainingLife: number = hero.alive ? hero.life / hero.maxLife : 0;
  const score: number = damage / life + (clear ? 1 - seconds / TRIAL.seconds : 0) + TRIAL.survival * remainingLife;
  if (![score, hero.mana, damage, remainingLife].every(Number.isFinite)) throw new Error('Invalid combat result for ' + JSON.stringify(candidate));
  return { monster, seed, clear, seconds, remainingLife, mana: hero.mana, damage, casts, score };
}
