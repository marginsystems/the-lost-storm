import type { Object3D } from 'three';
import { standHeight } from '../../sim/nav/climb.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { renderBudget } from '../mobile/quality.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import type { MonsterRoster } from './monster-roster.ts';
import { unloadedPieces } from './unloaded-pieces.ts';
import { nearArrival } from './monster-range.ts';
import type { FramePacer } from './paced-work.ts';
import { PACED_WORK, stepPaced, workPaced } from './paced-work.ts';
import { joinWaiting } from './joined-body.ts';

export const BODY_RAISE = {
  budgetMs: 12,
} as const;

export interface RaiseFrom {
  readonly x: number;
  readonly z: number;
}

export interface RaiseDeps {
  readonly body: (monster: MonsterState) => Object3D | null;
  readonly pacer: FramePacer;
  readonly preparing?: { readonly ready: Promise<unknown>; loaded(monster: MonsterState): boolean };
  readonly live: () => boolean;
}

function distance(monster: MonsterState, from: RaiseFrom): number {
  return Math.hypot(monster.pos.x - from.x, monster.pos.z - from.z);
}

export function raiseOrder(monsters: readonly MonsterState[], from: RaiseFrom): MonsterState[] {
  return monsters.filter((monster: MonsterState): boolean => monster.alive).toSorted((a: MonsterState, b: MonsterState): number => distance(a, from) - distance(b, from));
}

export async function raiseRoster(world: World, library: CharacterLibrary, roster: Pick<MonsterRoster, 'entryFor' | 'get'>, pacer: FramePacer, live: () => boolean, shown: () => boolean, characters?: Promise<unknown>): Promise<void> {
  const zone = world.zone;
  const loaded = (monster: MonsterState): boolean => {
    const rig: LoadedRig | undefined = library.rigs.get(monster.def.rig);
    return rig !== undefined && unloadedPieces(world.content, library, monster.def, rig).length === 0;
  };
  const body = (monster: MonsterState): Object3D | null => {
    if (shown() && roster.get(monster.id) !== undefined) return null;
    return roster.entryFor(world, monster, true)?.view.rig.root ?? null;
  };
  await raiseBodies(world, { body, pacer, live: (): boolean => live() && zone === world.zone, ...(characters === undefined ? {} : { preparing: { ready: characters, loaded } }) });
  await stepPaced(joinWaiting(), pacer, PACED_WORK.frameBudgetMs, live);
}

export function raiseBodies(world: World, deps: RaiseDeps): Promise<void> {
  const { zone, content } = world;
  const raise = (monster: MonsterState): void => {
    if (!deps.live() || !monster.alive) return;
    deps.body(monster)?.position.set(monster.pos.x, standHeight(zone, content.props, monster.pos.x, monster.pos.z), monster.pos.z);
  };
  const monsters: readonly MonsterState[] = renderBudget().name === 'mobile' ? world.monsters.filter((monster: MonsterState): boolean => nearArrival(world, monster)) : world.monsters;
  const later: MonsterState[] = [];
  const first = (monster: MonsterState): void => {
    if (deps.preparing !== undefined && !deps.preparing.loaded(monster)) later.push(monster);
    else raise(monster);
  };
  const finish = async (): Promise<void> => {
    if (later.length === 0 || !deps.live()) return;
    await deps.preparing?.ready;
    if (deps.live()) await workPaced(later, raise, deps.pacer, BODY_RAISE.budgetMs, null, deps.live);
  };
  return workPaced(raiseOrder(monsters, world.player.pos), first, deps.pacer, BODY_RAISE.budgetMs, null, deps.live).then(finish).catch((error: unknown): void => {
    warnInConsole(`Raising the bodies of ${zone.id} failed: ${String(error)}`);
  });
}
