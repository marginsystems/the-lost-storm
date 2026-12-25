import type { Bot } from '../sim/bot.ts';
import type { Content, ZoneExit } from '../sim/content/types.ts';
import type { Hoard, StairWay } from '../sim/world/run-types.ts';
import { takeStair } from '../sim/world/run-stair.ts';
import { isStair } from '../sim/world/stair-exit.ts';
import type { World } from '../sim/world/types.ts';
import { distance } from '../sim/math.ts';
import type { DescentJob, DescentOutcome, Watched } from './descent-band.ts';
import { DESCENT_BAND, descentHero, freshWatched, setOutFor, walk, walkFloor } from './descent-band.ts';
import type { Policies } from './simulate-policies.ts';

export const DESCENT_ROW = { most: 6, stands: [1, 2, 3, 5] } as const;

export interface RowFloor {
  readonly depth: number;
  readonly zone: string;
  readonly outcome: DescentOutcome;
  readonly kept: boolean;
  readonly seconds: number;
  readonly deaths: number;
  readonly gold: number;
  readonly items: number;
  readonly hoardGold: number;
  readonly hoardItems: number;
}

export interface DescentRowRun {
  readonly job: DescentJob;
  readonly floors: readonly RowFloor[];
}

interface Mark {
  readonly time: number;
  readonly deaths: number;
  readonly gold: number;
  readonly items: number;
}

function mark(bot: Bot, seen: Watched): Mark {
  return { time: bot.world.time, deaths: bot.deaths, gold: seen.gold, items: seen.items };
}

function reachesStair(bot: Bot, stair: ZoneExit, fallen: number): boolean {
  const { player } = bot.world;
  walk(bot, stair, stair.radius, (): boolean => !player.alive);
  return player.alive && bot.deaths === fallen && distance(player.pos, stair) <= stair.radius;
}

export function runRow(content: Content, policies: Policies, job: DescentJob, most: number = DESCENT_ROW.most): DescentRowRun {
  const seen: Watched = freshWatched();
  const bot: Bot = descentHero(content, policies, job, seen);
  const world: World = bot.world;
  const floors: RowFloor[] = [];
  let from: Mark = mark(bot, seen);
  const add = (at: Pick<RowFloor, 'depth' | 'zone' | 'outcome' | 'kept'>, hoard: Hoard | undefined): void => {
    const now: Mark = mark(bot, seen);
    floors.push({ ...at, seconds: now.time - from.time, deaths: now.deaths - from.deaths, gold: now.gold - from.gold, items: now.items - from.items, hoardGold: hoard?.gold ?? 0, hoardItems: hoard?.items ?? 0 });
    from = now;
  };
  setOutFor(world, job);
  world.player.waypoints.push(...DESCENT_BAND.zones.filter((zone: string): boolean => zone !== job.zone));
  for (;;) {
    const depth: number = world.run.active?.depth ?? job.depth;
    const zone: string = world.zone.id;
    const outcome: DescentOutcome = walkFloor(bot, job.red);
    const way: StairWay | undefined = world.run.way;
    const kept: boolean = outcome === 'cleared' && bot.deaths === from.deaths && way !== undefined;
    add({ depth, zone, outcome, kept }, world.run.hoard);
    const stair: ZoneExit | undefined = world.zone.exits.find(isStair);
    if (!kept || way === undefined || stair === undefined || floors.length >= most) break;
    if (!reachesStair(bot, stair, from.deaths)) {
      add({ ...way, outcome: 'deaths', kept: false }, undefined);
      break;
    }
    takeStair(world);
  }
  return { job, floors };
}

export interface RowStand {
  readonly depth: number;
  readonly stand: number;
  readonly runs: number;
  readonly reached: number;
  readonly minutes: number;
  readonly items: number;
  readonly gold: number;
  readonly hoardItems: number;
  readonly hoardGold: number;
}

export function rowStand(depth: number, stand: number, runs: readonly DescentRowRun[]): RowStand {
  let seconds: number = 0;
  let items: number = 0;
  let gold: number = 0;
  let hoardItems: number = 0;
  let hoardGold: number = 0;
  let reached: number = 0;
  for (const run of runs) {
    const walked: readonly RowFloor[] = run.floors.slice(0, stand);
    for (const floor of walked) {
      seconds += floor.seconds;
      items += floor.items;
      gold += floor.gold;
    }
    const last: RowFloor | undefined = walked[stand - 1];
    if (last === undefined || !last.kept) continue;
    reached += 1;
    hoardItems += last.hoardItems;
    hoardGold += last.hoardGold;
  }
  const minutes: number = Math.max(1 / 60, seconds / 60);
  const each: number = Math.max(1, reached);
  return { depth, stand, runs: runs.length, reached, minutes, items: (items + hoardItems) / minutes, gold: (gold + hoardGold) / minutes, hoardItems: hoardItems / each, hoardGold: hoardGold / each };
}

export function rowTable(rows: readonly RowStand[]): string {
  const head: string = '| from depth | goes home after | rows | got there | hoard items | hoard gold | items a min | gold a min |';
  const line: string = '|---|---|---|---|---|---|---|---|';
  return [head, line, ...rows.map((row: RowStand): string => `| ${row.depth} | ${row.stand} | ${row.runs} | ${row.reached} | ${row.hoardItems.toFixed(1)} | ${Math.round(row.hoardGold)} | ${row.items.toFixed(1)} | ${Math.round(row.gold)} |`)].join('\n');
}
