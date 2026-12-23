import type { Bot } from '../sim/bot.ts';
import { BOT, botFight, botStep, botWalkTo, createBot } from '../sim/bot.ts';
import type { FlaskDef } from '../sim/content/flasks.ts';
import type { Content, WeaponGroup, ZonePack } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import { distance } from '../sim/math.ts';
import { createRng } from '../sim/rng.ts';
import { refreshPlayer } from '../sim/world/character.ts';
import { createWorld } from '../sim/world/create.ts';
import type { Floor } from '../sim/world/descent-path.ts';
import { floorOf } from '../sim/world/descent-path.ts';
import { setFlaskTier } from '../sim/world/flask-tiers.ts';
import { setOut } from '../sim/world/run-table.ts';
import type { TemperRanks } from '../sim/world/run-types.ts';
import type { GroundItem, MonsterState, World, WorldEvent } from '../sim/world/types.ts';
import type { ArmPlan, GearModel } from './act-scaling.ts';
import { typicalGear } from './act-scaling.ts';
import { buildGroup } from './endgame-band.ts';
import type { BuildPolicy, Policies, SkillPolicy } from './simulate-policies.ts';
import { planFor } from './simulate-policies.ts';
import { spread } from './simulate-summary.ts';
import { raiseTo } from './simulate-trial.ts';

export type DescentGear = 'fresh' | 'farmed';

export const DESCENT_BAND = {
  depths: [1, 10, 20, 40, 60, 80, 100],
  builds: ['spec_kiln', 'spec_maelstrom', 'spec_squall_line', 'spec_far_dark', 'tank', 'caster', 'windrunner', 'spinner'],
  zones: ['under_hall', 'dam_of_hours', 'mended_ways', 'storm_rim'],
  seeds: [1, 2, 3],
  skill: 'average',
  settle: 3,
  limit: 600,
  deaths: 3,
  gate: 1.5,
  pack: 1.5,
  rouse: 4,
  temper: { edge: 10, ward: 10, pace: 10, fortune: 0 } satisfies TemperRanks,
  gear: { fresh: { dropsPerLevel: 8, lowestShare: 0.6 }, farmed: { dropsPerLevel: 100, lowestShare: 1 } } satisfies Readonly<Record<DescentGear, GearModel>>,
  good: ['rare', 'stormtouched'],
} as const;

export interface DescentJob {
  readonly build: string;
  readonly depth: number;
  readonly zone: string;
  readonly seed: number;
  readonly red: boolean;
  readonly gear: DescentGear;
}

export type DescentOutcome = 'cleared' | 'deaths' | 'timeout';

export interface DescentRun {
  readonly job: DescentJob;
  readonly outcome: DescentOutcome;
  readonly seconds: number;
  readonly wardenSeconds: number;
  readonly deaths: number;
  readonly wardenDeaths: number;
  readonly gold: number;
  readonly items: number;
  readonly good: number;
  readonly warden: string;
  readonly wardenMods: readonly string[];
  readonly wardenSkills: readonly string[];
}

interface Watched {
  gold: number;
  items: number;
  good: number;
  readonly seen: Set<number>;
  readonly skills: Set<string>;
  wardenAt: number | null;
  wardenDeaths: number;
  warden: MonsterState | null;
}

function watch(world: World, seen: Watched, events: readonly WorldEvent[]): void {
  for (const event of events) {
    if (event.type === 'descent_warden') {
      seen.wardenAt = world.time;
      seen.warden = world.monsters.find((monster: MonsterState): boolean => monster.id === event.monsterId) ?? null;
    }
    if (event.type === 'hazard' && !event.burst && event.hazard.ownerId === seen.warden?.id) seen.skills.add(event.hazard.skill.id);
    if (event.type === 'death' && event.team === 'player' && seen.wardenAt !== null) seen.wardenDeaths += 1;
  }
  for (const monster of world.monsters) if (monster.alive && monster.def.dormant !== null && distance(monster.pos, world.player.pos) <= DESCENT_BAND.rouse) monster.aggro = true;
  const action: string | undefined = seen.warden?.action?.skill.id;
  if (action !== undefined) seen.skills.add(action);
  for (const ground of world.ground) count(seen, ground);
}

function count(seen: Watched, ground: GroundItem): void {
  if (seen.seen.has(ground.id)) return;
  seen.seen.add(ground.id);
  if (ground.content.kind === 'gold') seen.gold += ground.content.amount;
  if (ground.content.kind !== 'item') return;
  seen.items += 1;
  if (DESCENT_BAND.good.some((rarity: string): boolean => ground.content.kind === 'item' && ground.content.item.rarity === rarity)) seen.good += 1;
}

export function descentHero(content: Content, policies: Policies, job: DescentJob, seen: Watched): Bot {
  const skill: SkillPolicy | undefined = policies.skills.get(DESCENT_BAND.skill);
  const build: BuildPolicy | undefined = policies.builds.get(job.build);
  const group: WeaponGroup | null = build === undefined ? null : buildGroup(content, build);
  if (skill === undefined || build === undefined || group === null) throw new Error(`no policy ${job.build}`);
  const world: World = createWorld(content, { seed: job.seed, save: null, opening: false, ...(build.hero === null ? {} : { hero: build.hero }) });
  const bot: Bot = createBot(world, skill.habits, (events: readonly WorldEvent[]): void => watch(world, seen, events), { ...planFor(skill, build), loot: false, paths: [group.path] });
  raiseTo(world, content.player.xp.maxLevel);
  for (let waited: number = 0; waited < DESCENT_BAND.settle; waited += BOT.step) botStep(bot, []);
  const plan: ArmPlan = { arm: { name: build.name, build: build.name, kinds: group.kinds }, weights: build.weights, focus: build.focus, route: world.player.allocated };
  world.player.equipped = typicalGear(content, plan, world.player.level, createRng(job.seed), DESCENT_BAND.gear[job.gear]);
  world.run.temper = { ...DESCENT_BAND.temper };
  for (const flask of world.player.flasks) {
    const base: FlaskDef | undefined = content.flasks.find((entry: FlaskDef): boolean => entry.id === flask.def.id);
    if (base !== undefined) setFlaskTier(base, flask, base.tiers.length);
  }
  refreshPlayer(world);
  for (let waited: number = 0; waited < DESCENT_BAND.settle; waited += BOT.step) botStep(bot, []);
  world.player.life = world.player.maxLife;
  world.player.mana = world.player.stats.maxMana;
  return bot;
}

function walk(bot: Bot, to: Vec2, radius: number, over: () => boolean): void {
  if (!over()) botWalkTo(bot, bot.world.zone.id, to, radius);
}

export function runDescent(content: Content, policies: Policies, job: DescentJob): DescentRun {
  const seen: Watched = { gold: 0, items: 0, good: 0, seen: new Set<number>(), skills: new Set<string>(), wardenAt: null, wardenDeaths: 0, warden: null };
  const bot: Bot = descentHero(content, policies, job, seen);
  const world: World = bot.world;
  world.player.waypoints.push(job.zone);
  world.run.bestDepth = job.depth;
  world.run.unlocked = job.depth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: job.zone, depth: job.depth, pins: [], route: { seed: 0, choices: [] } });
  const floor: Floor | undefined = floorOf(world.zone);
  if (floor === undefined) throw new Error(`no floor for ${job.zone}`);
  const start: number = world.time;
  const over = (): boolean => world.run.active === null || bot.deaths >= DESCENT_BAND.deaths || world.time - start >= DESCENT_BAND.limit;
  floor.forks.forEach((fork, index: number): void => {
    const left: boolean = fork.redLeft === job.red;
    walk(bot, { x: left ? fork.left : fork.right, z: fork.cut }, DESCENT_BAND.gate, over);
    const next: number = floor.forks[index + 1]?.cut ?? floor.arena;
    const split: number = fork.split ?? floor.middle;
    const packs: ZonePack[] = world.zone.packs.filter((pack: ZonePack): boolean => pack.z < fork.cut && pack.z > next && pack.x < split === left).toSorted((a: ZonePack, b: ZonePack): number => b.z - a.z);
    for (const pack of packs) {
      walk(bot, pack, DESCENT_BAND.pack, over);
      if (!over()) botFight(bot, over, null);
    }
  });
  while (!over()) {
    if (world.runTrial !== null && world.runTrial.progress < world.runTrial.goal) {
      const prey: MonsterState | undefined = world.monsters.filter((monster: MonsterState): boolean => monster.alive).toSorted((a: MonsterState, b: MonsterState): number => distance(a.pos, world.player.pos) - distance(b.pos, world.player.pos))[0];
      if (prey === undefined) break;
      walk(bot, { x: prey.pos.x, z: prey.pos.z }, DESCENT_BAND.pack, over);
      if (!over()) botFight(bot, over, null);
      continue;
    }
    walk(bot, { x: floor.middle, z: floor.arena - 1 }, DESCENT_BAND.gate, over);
    if (!over()) botFight(bot, over, null);
  }
  const outcome: DescentOutcome = world.run.active === null ? 'cleared' : bot.deaths >= DESCENT_BAND.deaths ? 'deaths' : 'timeout';
  return {
    job, outcome, seconds: world.time - start, wardenSeconds: seen.wardenAt === null ? 0 : world.time - seen.wardenAt, deaths: bot.deaths, wardenDeaths: seen.wardenDeaths,
    gold: seen.gold, items: seen.items, good: seen.good, warden: seen.warden?.def.id ?? '-', wardenMods: seen.warden?.def.mods ?? [], wardenSkills: [...seen.skills].toSorted(),
  };
}

export interface DescentRow {
  readonly depth: number;
  readonly runs: number;
  readonly cleared: number;
  readonly inTime: number;
  readonly seconds: number;
  readonly wardenSeconds: number;
  readonly deaths: number;
  readonly goldPerMinute: number;
  readonly itemsPerMinute: number;
  readonly goodPerMinute: number;
  readonly fights: number;
}

export function descentRow(depth: number, runs: readonly DescentRun[], limit: number): DescentRow {
  const minutes: number = runs.reduce((sum: number, run: DescentRun): number => sum + run.seconds, 0) / 60;
  const rate = (read: (run: DescentRun) => number): number => runs.reduce((sum: number, run: DescentRun): number => sum + read(run), 0) / Math.max(1 / 60, minutes);
  const cleared: readonly DescentRun[] = runs.filter((run: DescentRun): boolean => run.outcome === 'cleared');
  return {
    depth, runs: runs.length, cleared: cleared.length, inTime: cleared.filter((run: DescentRun): boolean => run.seconds < limit).length,
    seconds: cleared.length === 0 ? 0 : spread(cleared.map((run: DescentRun): number => run.seconds)).median,
    wardenSeconds: cleared.length === 0 ? 0 : spread(cleared.map((run: DescentRun): number => run.wardenSeconds)).median,
    deaths: runs.reduce((sum: number, run: DescentRun): number => sum + run.deaths, 0) / Math.max(1, runs.length),
    goldPerMinute: rate((run: DescentRun): number => run.gold), itemsPerMinute: rate((run: DescentRun): number => run.items), goodPerMinute: rate((run: DescentRun): number => run.good),
    fights: new Set<string>(runs.filter((run: DescentRun): boolean => run.wardenSkills.length > 0).map((run: DescentRun): string => run.wardenSkills.join('+'))).size,
  };
}

function tenth(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export function descentTable(rows: readonly DescentRow[]): string {
  const head: string = '| depth | runs | cleared | under 8 min | clear s | warden s | deaths a run | gold a min | items a min | rare or better a min | different warden fights |';
  const line: string = '|---|---|---|---|---|---|---|---|---|---|---|';
  return [head, line, ...rows.map((row: DescentRow): string => `| ${row.depth} | ${row.runs} | ${row.cleared} | ${row.inTime} | ${tenth(row.seconds)} | ${tenth(row.wardenSeconds)} | ${tenth(row.deaths)} | ${Math.round(row.goldPerMinute)} | ${tenth(row.itemsPerMinute)} | ${tenth(row.goodPerMinute)} | ${row.fights} |`)].join('\n');
}
