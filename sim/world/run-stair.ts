import type { StairDef } from '../content/run-table-types.ts';
import type { ZoneDef } from '../content/types.ts';
import { PATH } from './descent-path.ts';
import { growHoard, longerRow, loseHoard, restartRow } from './run-hoard.ts';
import { payOwed, winHoard } from './run-spoils.ts';
import { beginRun, reachedLevels } from './run-table.ts';
import { depthAdvance, depthLevel, LADDER, paceTarget, runElapsed } from './run-state.ts';
import type { RunSetup, StairWay } from './run-types.ts';
import { partyMembers } from './party.ts';
import { isStair } from './stair-exit.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

type RunCleared = Extract<WorldEvent, { readonly type: 'run_ended' }>;

export function freshRoute(world: World): NonNullable<RunSetup['route']> {
  return { layout: 2, seed: world.rng.int(1, PATH.seedMax), choices: [] };
}

function wayDown(world: World, from: string, depth: number, elapsed: number): StairWay | null {
  const grounds: readonly ZoneDef[] = reachedLevels(world).filter((zone: ZoneDef): boolean => zone.id !== from);
  const next: ZoneDef | undefined = grounds.length === 0 ? undefined : grounds[world.rng.int(0, grounds.length - 1)];
  return next === undefined ? null : { zone: next.id, depth: paceTarget(world.content.runTable.depths, depth, elapsed) };
}

function openStair(world: World, ended: RunCleared): void {
  const stair: StairDef | undefined = world.content.runTable.stair;
  const elapsed: number = ended.elapsed ?? LADDER.limit;
  if (depthAdvance(elapsed) === 0) {
    loseHoard(world, 'late');
    return;
  }
  const warden: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId);
  if (stair === undefined || warden === undefined || warden.def.rank === null || !world.zone.exits.some(isStair)) return;
  const way: StairWay | null = wayDown(world, ended.zone, ended.depth, elapsed);
  if (way === null) return;
  const level: number = Math.min(world.content.player.xp.maxLevel, depthLevel(world.content.runTable.depths, ended.depth));
  const hoard = growHoard(stair, world.run.hoard, ended.depth, ended.gold ?? 0, { level, monster: warden.def.id, rank: warden.def.rank.id, zone: ended.zone });
  const record: boolean = longerRow(world.run.longest, hoard.row, ended.depth);
  world.run.hoard = hoard;
  world.run.way = way;
  if (record) world.run.longest = { row: hoard.row, depth: ended.depth };
  world.events.push({ type: 'stair_opened', zone: way.zone, depth: way.depth, row: hoard.row, record });
}

export function takeStair(world: World): void {
  const way: StairWay | undefined = world.run.way;
  const zone: ZoneDef | undefined = way === undefined ? undefined : world.content.zones.get(way.zone);
  if (way === undefined || zone === undefined || world.run.active !== null) return;
  beginRun(world, zone, { zone: way.zone, depth: way.depth, pins: [], route: freshRoute(world) }, 0, false);
  for (const hero of partyMembers(world)) {
    if (!hero.alive) continue;
    hero.life = hero.maxLife;
    hero.mana = hero.stats.maxMana;
  }
}

export function stepStair(world: World): void {
  const cleared: RunCleared | undefined = world.events.find((event: WorldEvent): event is RunCleared => event.type === 'run_ended' && event.end === 'cleared');
  if (cleared !== undefined) openStair(world, cleared);
  if (world.run.active !== null) {
    if (!world.player.alive) loseHoard(world, 'fell');
    else if (runElapsed(world.run) >= LADDER.limit) loseHoard(world, 'late');
  } else if (world.zone.kind === 'town') {
    delete world.run.way;
    winHoard(world);
  } else if (!world.player.alive) restartRow(world);
  payOwed(world);
}
