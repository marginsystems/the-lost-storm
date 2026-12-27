import { partyHeroes } from './heroes.ts';
import { endBossFight } from './boss-fall.ts';
import { phaseLesson } from '../rl/echo-experience.ts';
import { boonTouches } from '../boons.ts';
import type { BossDef, BossFirstKill, BossPhase, BossSkill, LineDef, SkillDef } from '../content/types.ts';
import { xpToNextLevel } from '../progression.ts';
import { breakCount, measureSkill, unseal } from './count.ts';
import { hasBoss, monsterById } from './monster-index.ts';
import { grantXp, refreshHero } from './character.ts';
import { writeFlags } from './flags.ts';
import { makeItem } from './ledger.ts';
import { rollDrop } from './loot.ts';
import { dropOnGround } from './ground.ts';
import { lootOwner } from './party.ts';
import type { ItemInstance, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

export const BOSS_DEFEATED: string = 'defeated';

export function phaseAt(boss: BossDef, lifeFraction: number): number {
  let phase: number = 0;
  boss.phases.forEach((entry: BossPhase, index: number): void => {
    if (lifeFraction <= entry.below) phase = index;
  });
  return phase;
}

export function lifePhase(monster: MonsterState, boss: BossDef): number {
  return Math.max(monster.phase, phaseAt(boss, Math.max(0, monster.life) / monster.maxLife));
}

export function pickBossSkill(world: World, monster: MonsterState, boss: BossDef): SkillDef | null {
  const phase: BossPhase | undefined = boss.phases[lifePhase(monster, boss)];
  if (phase !== undefined && phase.measure.length > 0) return measureSkill(world, monster, phase);
  const options: readonly BossSkill[] = phase?.skills ?? [];
  const usable: BossSkill[] = options.filter((option: BossSkill): boolean => world.content.skills.has(option.skill) && (monster.cooldowns[option.skill] ?? 0) <= 0);
  if (usable.length === 0) {
    let soonest: BossSkill | null = null;
    for (const option of options) {
      if (soonest === null || (monster.cooldowns[option.skill] ?? 0) < (monster.cooldowns[soonest.skill] ?? 0)) soonest = option;
    }
    return soonest === null ? null : (world.content.skills.get(soonest.skill) ?? null);
  }
  const total: number = usable.reduce((sum: number, option: BossSkill): number => sum + option.weight, 0);
  let roll: number = world.rng.next() * total;
  for (const option of usable) {
    roll -= option.weight;
    if (roll < 0) return world.content.skills.get(option.skill) ?? null;
  }
  return world.content.skills.get(usable.at(-1)?.skill ?? '') ?? null;
}

export function bark(world: World, lineIds: readonly string[]): void {
  for (const lineId of lineIds) {
    const line: LineDef | undefined = world.content.lines.get(lineId);
    if (line !== undefined) world.events.push({ type: 'bark', speaker: line.speaker, line });
  }
}

function reward(world: World, monster: MonsterState, boss: BossDef, hero: PlayerState): void {
  for (let dropped: number = 0; dropped < boss.drop.items; dropped += 1) {
    const level: number = Math.max(monster.level, hero.level);
    const item: ItemInstance | null = boss.drop.base === undefined
      ? rollDrop(world, level, world.content.leaning ? null : boss.drop.floor, { kind: 'boss', monster: monster.def.id, zone: world.zone.id }, world.content.leaning ? boss.drop.floor : null, hero)
      : makeItem(world, level, boss.drop.base, boss.drop.floor, { kind: 'boss', monster: monster.def.id, zone: world.zone.id }, world.rng, null, hero);
    if (item === null) continue;
    dropOnGround(world, monster.pos, { kind: 'item', item }, lootOwner(world, hero));
  }
  if (boss.drop.goldMax > 0) dropOnGround(world, monster.pos, { kind: 'gold', amount: Math.max(1, Math.round(world.rng.int(boss.drop.goldMin, boss.drop.goldMax) * (1 + hero.stats.goldFind))) }, lootOwner(world, hero));
}

function firstVictory(boss: BossDef, hero: PlayerState): BossFirstKill | null {
  const first: BossFirstKill | null = boss.firstKill;
  return first === null || hero.flags[first.flag] !== undefined ? null : first;
}

function rewardFirst(world: World, monster: MonsterState, first: BossFirstKill, hero: PlayerState): void {
  const boonChanged: boolean = writeFlags(world, { [first.flag]: BOSS_DEFEATED }, hero) && boonTouches(world.content, [first.flag]);
  const levelBefore: number = hero.level;
  const xp: number = Math.round(xpToNextLevel(world.content.player.xp, hero.level) * first.xpShare);
  if (xp > 0) grantXp(world, xp, null, hero);
  if (boonChanged && hero.level === levelBefore) refreshHero(world, hero);
  if (first.goldMax > 0) dropOnGround(world, monster.pos, { kind: 'gold', amount: Math.max(1, world.rng.int(first.goldMin, first.goldMax)) }, lootOwner(world, hero));
}

function bossOf(world: World, monsterId: number): MonsterState | null {
  const monster: MonsterState | undefined = monsterById(world, monsterId);
  return monster === undefined || monster.def.boss === null ? null : monster;
}

function onAggro(world: World, monsterId: number): void {
  const monster: MonsterState | undefined = monsterById(world, monsterId);
  if (monster === undefined) return;
  if (monster.def.boss !== null) {
    bark(world, monster.def.boss.barks.aggro);
    return;
  }
  const said: string | undefined = monster.def.barks[world.rng.int(0, monster.def.barks.length - 1)];
  if (monster.def.barks.length > 0 && said !== undefined) bark(world, [said]);
}

export function openerQueued(monster: MonsterState): boolean {
  const queued: string | null = monster.nextSkill?.id ?? null;
  return queued !== null && (monster.def.boss?.phases.some((phase: BossPhase): boolean => phase.opener === queued) ?? false);
}

export function openerOf(world: World, entered: readonly BossPhase[]): SkillDef | null {
  const opener: string | null = entered.findLast((phase: BossPhase): boolean => phase.opener !== null)?.opener ?? null;
  return opener === null ? null : (world.content.skills.get(opener) ?? null);
}

function onHurt(world: World, monsterId: number): void {
  const monster: MonsterState | null = bossOf(world, monsterId);
  const boss: BossDef | null = monster?.def.boss ?? null;
  if (monster === null || boss === null) return;
  const phase: number = lifePhase(monster, boss);
  if (phase <= monster.phase) return;
  for (const hero of partyHeroes(world)) phaseLesson(world, monster, hero);
  for (let entered: number = monster.phase + 1; entered <= phase; entered += 1) {
    world.events.push({ type: 'boss_phase', monsterId: monster.id, phase: entered });
    bark(world, boss.phases[entered]?.barks ?? []);
    unseal(world, boss, entered);
  }
  monster.nextSkill = openerOf(world, boss.phases.slice(monster.phase + 1, phase + 1));
  monster.phase = phase;
  monster.measureStep = 0;
  monster.held = false;
}

function onDeath(world: World, monsterId: number): void {
  const monster: MonsterState | null = bossOf(world, monsterId);
  const boss: BossDef | null = monster?.def.boss ?? null;
  if (monster === null || boss === null) return;
  const sharing: readonly PlayerState[] = world.heroes.filter((hero: PlayerState): boolean => monster.credited.includes(hero.id));
  for (const hero of sharing) reward(world, monster, boss, hero);
  const victories: readonly (readonly [PlayerState, BossFirstKill])[] = sharing.flatMap((hero: PlayerState): (readonly [PlayerState, BossFirstKill])[] => {
    const victory: BossFirstKill | null = firstVictory(boss, hero);
    return victory === null ? [] : [[hero, victory]];
  });
  world.events.push({ type: 'boss_defeated', monsterId: monster.id, monster: monster.def.id, heroes: sharing.map((hero: PlayerState): number => hero.id), firstFor: victories.map(([hero]): number => hero.id), yielded: monster.yielded });
  for (const [hero, victory] of victories) rewardFirst(world, monster, victory, hero);
  endBossFight(world, monster);
  bark(world, boss.barks.death);
}

export function stepBosses(world: World): void {
  const count: number = world.events.length;
  const anyBoss: boolean = hasBoss(world);
  for (let i: number = 0; i < count; i += 1) {
    const event: WorldEvent | undefined = world.events[i];
    if (event === undefined) continue;
    if (event.type === 'aggro') onAggro(world, event.monsterId);
    else if (anyBoss && event.type === 'damage' && event.targetTeam === 'monster') onHurt(world, event.targetId);
    else if (anyBoss && event.type === 'death' && event.team === 'monster') {
      const fallen: MonsterState | undefined = monsterById(world, event.actorId);
      if (fallen !== undefined) breakCount(world, fallen);
      onDeath(world, event.actorId);
    }
  }
}
