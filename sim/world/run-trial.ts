import { bankForge, forgeWarden, lightClocks } from './clockforge.ts';
import { PLAYER_SIDE } from '../content/combat-types.ts';
import type { PackRankDef } from '../content/rank-types.ts';
import type { RunDepthsDef } from '../content/run-table-types.ts';
import type { MonsterDef, ZonePack } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { lineOfSight, nearestWalkable, routedGrid } from '../nav/grid.ts';
import { allHold } from './conditions.ts';
import { shieldOf } from './descent-pack.ts';
import { floorOf, PATH, pathPowers } from './descent-path.ts';
import { modsNamed, withMods } from './elites.ts';
import { regardOf } from './factions.ts';
import { dropOnGround } from './ground.ts';
import { lootOwner } from './party.ts';
import { rankPack } from './ranks.ts';
import { levelMonsters } from './run-picks.ts';
import { rankContent, shapeDefs } from './run-shape.ts';
import type { RunShaping } from './run-state.ts';
import { depthLevel, endRun, maxUnlockedDepth, paceTarget, runElapsed, setupReward, shapedHere, shapingOf } from './run-state.ts';
import { openedBy } from './vow-rules.ts';
import { earnedMarks } from './run-temper.ts';
import type { RunSetup, RunTrialState } from './run-types.ts';
import { spawnMonster } from './spawn.ts';
import { wardenKind } from './warden-kind.ts';
import type { MonsterState, PlayerState, World } from './types.ts';

const TRIAL = {
  normalWeight: 1,
  magicWeight: 2,
  rareWeight: 4,
  leaderWeight: 6,
  wardenRing: 7,
  wardenSteps: 12,
  wardenSnap: 10,
  wardenPool: 3,
} as const;

export function monsterProgressWeight(world: World, monster: MonsterState): number {
  if (monster.revived || monster.summonerId !== null || monster.def.boss !== null) return 0;
  if (regardOf(world.content, PLAYER_SIDE, monster.def.faction) !== 'hostile') return 0;
  const rank = monster.def.rank;
  if (rank === null) return TRIAL.normalWeight;
  if (rank.leader) return TRIAL.leaderWeight;
  if (rank.id === 'rare') return TRIAL.rareWeight;
  if (rank.id === 'magic') return TRIAL.magicWeight;
  return TRIAL.normalWeight;
}

function waitingWeight(world: World): number {
  let total: number = 0;
  for (const pack of world.zone.packs) {
    if (world.spawnedPacks.includes(pack) || !allHold(world, pack.when)) continue;
    for (const member of pack.members) {
      const def: MonsterDef | undefined = world.content.monsters.get(member.monster);
      if (def !== undefined && def.boss === null && regardOf(world.content, PLAYER_SIDE, def.faction) === 'hostile') {
        total += member.count * TRIAL.normalWeight;
      }
    }
  }
  return total;
}

export function startRunTrial(world: World): void {
  const active: RunSetup | null = shapedHere(world);
  if (active === null) {
    world.runTrial = null;
    return;
  }
  const live: number = world.monsters.reduce((sum: number, monster: MonsterState): number => sum + (monster.alive ? monsterProgressWeight(world, monster) : 0), 0);
  const total: number = live + waitingWeight(world);
  const goal: number = Math.max(1, Math.round(total * (floorOf(world.zone) === undefined ? world.content.runTable.depths.clearShare : PATH.clearShare)));
  world.runTrial = { zone: active.zone, depth: active.depth, progress: 0, goal, wardenId: null, wardenName: null, cleared: false };
}

export function syncRunTrial(world: World): void {
  const active: RunSetup | null = shapedHere(world);
  if (active === null) {
    if (world.run.active === null && world.runTrial !== null && !world.runTrial.cleared) world.runTrial = null;
    return;
  }
  if (world.runTrial !== null && world.runTrial.zone === active.zone && world.runTrial.depth === active.depth && !world.runTrial.cleared) {
    if (world.runTrial.wardenId !== null && !world.monsters.some((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId && monster.alive)) {
      startRunTrial(world);
    }
    return;
  }
  startRunTrial(world);
}

function wardenRank(world: World): PackRankDef | null {
  const ranks: readonly PackRankDef[] = world.content.packRanks.ranks;
  return ranks.find((rank: PackRankDef): boolean => rank.id === 'rare' && rank.leader !== null) ?? ranks.toReversed().find((rank: PackRankDef): boolean => rank.leader !== null) ?? null;
}

function pickWardenBase(world: World): MonsterDef | null {
  const candidates: MonsterDef[] = levelMonsters(world.content, world.zone)
    .filter((monster: MonsterDef): boolean => monster.behaviour.type !== 'fixed' && regardOf(world.content, PLAYER_SIDE, monster.faction) === 'hostile')
    .toSorted((a: MonsterDef, b: MonsterDef): number => (b.life === a.life ? a.id.localeCompare(b.id) : b.life - a.life));
  if (candidates.length === 0) return null;
  const top: readonly MonsterDef[] = candidates.slice(0, Math.min(TRIAL.wardenPool, candidates.length));
  return top[world.rng.int(0, top.length - 1)] ?? top[0] ?? null;
}

function wardenSpot(world: World, near: Vec2): Vec2 {
  const grid = routedGrid(world.grid);
  let fallback: Vec2 | null = null;
  for (let step: number = 0; step < TRIAL.wardenSteps; step += 1) {
    const angle: number = (step / TRIAL.wardenSteps) * Math.PI * 2;
    const probe: Vec2 = { x: near.x + Math.cos(angle) * TRIAL.wardenRing, z: near.z + Math.sin(angle) * TRIAL.wardenRing };
    const candidate: Vec2 | null = nearestWalkable(grid, probe, 2);
    if (candidate === null) continue;
    if (lineOfSight(world.grid, near, candidate)) return candidate;
    fallback ??= candidate;
  }
  return fallback ?? nearestWalkable(grid, near, TRIAL.wardenSnap) ?? { x: near.x, z: near.z };
}

function spawnDepthWarden(world: World, active: RunSetup, near: Vec2): MonsterState | null {
  const base: MonsterDef | null = pickWardenBase(world);
  if (base === null) return null;
  const depths: RunDepthsDef = world.content.runTable.depths;
  const level: number = depthLevel(depths, active.depth);
  const shaping: RunShaping = shapingOf(world.content, active);
  const floor = floorOf(world.zone);
  const without: readonly string[] = wardenKind(world.content, active)?.without ?? [];
  const given: ReadonlySet<string> = new Set<string>([...shaping.mods, ...pathPowers(world.zone, active)]);
  const absent: readonly string[] = without.filter((id: string): boolean => !given.has(id));
  const excludedFromRandomRolls = modsNamed(world.content.monsterMods, [...shaping.mods, ...without, ...(floor?.forks.map((fork): string => fork.power) ?? [])]);
  const ranked: MonsterDef = rankPack(rankContent(world.content, shaping, absent), world.rng, wardenRank(world), [base], level, excludedFromRandomRolls)[0] ?? base;
  const empowered = withMods(ranked, modsNamed(world.content.monsterMods, pathPowers(world.zone, active)));
  const shaped: MonsterDef = shapeDefs(world.content, shaping, [empowered])[0] ?? empowered;
  const wardenDef: MonsterDef = forgeWarden(world, active, { ...shaped, scale: shaped.scale * depths.wardenSize, life: shaped.life * depths.wardenLife / shieldOf(shaped.guard) });
  const packId: number = world.nextPackId;
  world.nextPackId += 1;
  const spot: Vec2 = wardenSpot(world, near);
  const warden: MonsterState = spawnMonster(world, wardenDef, packId, spot, { summonerId: null, scatter: 0, revived: false, level });
  warden.aggro = true;
  lightClocks(world, active, warden, near);
  world.events.push({ type: 'aggro', monsterId: warden.id });
  world.events.push({ type: 'descent_warden', zone: active.zone, depth: active.depth, monsterId: warden.id, name: warden.def.name });
  return warden;
}

function clearGoldOf(world: World, active: RunSetup, killer: PlayerState): number {
  const depths: RunDepthsDef = world.content.runTable.depths;
  const base: number = depths.clearGoldBase + depths.clearGoldPerDepth * active.depth;
  const reward = setupReward(world.content, active);
  return Math.max(0, Math.round(base * (1 + killer.stats.goldFind) * (1 + reward.gold)));
}

function completeDescent(world: World, active: RunSetup, at: Vec2, killer: PlayerState): void {
  const temper = world.content.runTable.temper;
  const beforeMarks: number = earnedMarks(temper, world.run.bestDepth, world.run.clears);
  const previous = maxUnlockedDepth(world.content, world.run);
  const reached = paceTarget(world.content.runTable.depths, active.depth, runElapsed(world.run));
  const unlockedDepth: number | null = reached > previous ? reached : null;
  world.run.unlocked = unlockedDepth ?? previous;
  const vowOpened: boolean = openedBy(world.content, world.run.bestDepth, active.depth) !== null;
  if (active.depth > world.run.bestDepth) world.run.bestDepth = active.depth;
  world.run.clears += 1;
  const marksGained: number = Math.max(0, earnedMarks(temper, world.run.bestDepth, world.run.clears) - beforeMarks);
  const gold: number = Math.round(clearGoldOf(world, active, killer) * bankForge(world, active, at) * (1 + pathPowers(world.zone, active).length * PATH.gold));
  if (gold > 0) dropOnGround(world, at, { kind: 'gold', amount: gold }, lootOwner(world, killer));
  if (world.runTrial !== null) world.runTrial.cleared = true;
  endRun(world, 'cleared', unlockedDepth, marksGained, vowOpened, gold);
}

function zoneExhausted(world: World): boolean {
  if (world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.def.boss === null && regardOf(world.content, PLAYER_SIDE, monster.def.faction) === 'hostile')) return false;
  return !world.zone.packs.some((pack: ZonePack): boolean => !world.spawnedPacks.includes(pack) && allHold(world, pack.when));
}

export function advanceRunTrial(world: World, victim: MonsterState, killer: PlayerState): void {
  const active: RunSetup | null = shapedHere(world);
  if (active === null) return;
  if (world.runTrial === null || world.runTrial.zone !== active.zone) startRunTrial(world);
  const trial: RunTrialState | null = world.runTrial;
  if (trial === null || trial.cleared) return;
  if (trial.wardenId !== null) {
    if (victim.id === trial.wardenId) completeDescent(world, active, victim.pos, killer);
    return;
  }
  trial.progress = Math.min(trial.goal, trial.progress + monsterProgressWeight(world, victim));
  if (trial.progress < trial.goal && !zoneExhausted(world)) return;
  trial.progress = trial.goal;
  if (floorOf(world.zone) === undefined) summonWarden(world, active, trial, killer);
}

export function stepDescent(world: World): void {
  const floor = floorOf(world.zone);
  if (floor === undefined) return;
  const active = shapedHere(world);
  const trial = world.runTrial;
  const hero = world.player;
  if (!hero.alive || active?.route === undefined || trial === null || trial.wardenId !== null || trial.cleared) return;
  const choices = active.route.choices;
  const fork = floor.forks[choices.length];
  if (fork !== undefined) {
    if (hero.pos.z <= fork.cut) choices.push((hero.pos.x < (fork.split ?? floor.middle)) === fork.redLeft);
    return;
  }
  if (trial.progress >= trial.goal && hero.pos.z <= floor.arena && Math.abs(hero.pos.x - floor.middle) <= PATH.cell * 7) summonWarden(world, active, trial, hero);
}

function summonWarden(world: World, active: RunSetup, trial: RunTrialState, killer: PlayerState): void {
  const warden: MonsterState | null = spawnDepthWarden(world, active, killer.pos);
  if (warden === null) {
    completeDescent(world, active, killer.pos, killer);
    return;
  }
  trial.wardenId = warden.id;
  trial.wardenName = warden.def.name;
}
