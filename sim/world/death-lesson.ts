import type { SkillDef } from '../content/types.ts';
import { lawAt } from './depth-law.ts';
import { hoardHolds } from './run-hoard.ts';
import { LADDER, runElapsed, shapedHere } from './run-state.ts';
import type { Hoard, RunSetup } from './run-types.ts';
import type { FlaskState, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

export type BlowKind = 'crush' | 'ring' | 'swing' | 'leap' | 'shot' | 'ground' | 'burn';

export interface RunLesson {
  readonly powers: readonly string[];
  readonly law: string | null;
  readonly share: number;
  readonly cost: number;
  readonly late: boolean;
  readonly hoardLost: boolean;
}

export interface DeathLesson {
  readonly blow: BlowKind | null;
  readonly lifeShare: number;
  readonly drinkLeft: boolean;
  readonly heroLevel: number;
  readonly foeLevel: number | null;
  readonly run?: RunLesson | null;
}

type Blow = Extract<WorldEvent, { readonly type: 'damage' }>;

export function blowKind(skill: SkillDef): BlowKind | null {
  if (skill.leap !== null) return 'leap';
  const delivery = skill.delivery;
  switch (delivery.type) {
    case 'nova':
      return skill.lifeStrike > 0 ? 'crush' : 'ring';
    case 'arc':
      return 'swing';
    case 'blink':
      return 'leap';
    case 'projectile':
    case 'beam':
    case 'chain':
      return 'shot';
    case 'mark':
    case 'field':
    case 'area':
      return 'ground';
    case 'dash':
    case 'revive':
    case 'summon':
      return null;
  }
  return null;
}

function drinkLeft(player: PlayerState): boolean {
  return player.flasks.some((flask: FlaskState): boolean => flask.def.resource === 'life' && flask.charges >= flask.def.chargesPerUse && flask.doses.length === 0);
}

function hoardAtRisk(world: World): boolean {
  const hoard: Hoard | undefined = world.run.hoard;
  return hoard !== undefined && hoardHolds(hoard) && (world.run.active !== null || world.zone.kind !== 'town');
}

function runLesson(world: World, player: PlayerState, blow: Blow, source: MonsterState | undefined): RunLesson | null {
  const setup: RunSetup | null = shapedHere(world);
  const own: boolean = player === world.player;
  const hoardLost: boolean = own && hoardAtRisk(world);
  if (setup === null && !hoardLost) return null;
  return {
    powers: source?.def.mods ?? [],
    law: setup === null ? null : (lawAt(world.content, setup.depth)?.id ?? null),
    share: blow.amount / Math.max(1, player.maxLife),
    cost: own && world.run.active !== null ? LADDER.death : 0,
    late: runElapsed(world.run) >= LADDER.limit,
    hoardLost,
  };
}

export function deathLesson(world: World, player: PlayerState, blow: Blow, source: MonsterState | undefined): DeathLesson | null {
  if (world.zone.duel !== null) return null;
  return {
    blow: blow.burn ? 'burn' : blowKind(blow.skill),
    lifeShare: blow.skill.lifeStrike,
    drinkLeft: drinkLeft(player),
    heroLevel: player.level,
    foeLevel: source?.level ?? null,
    run: runLesson(world, player, blow, source),
  };
}
