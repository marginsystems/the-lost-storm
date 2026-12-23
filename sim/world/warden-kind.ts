import type { WardenKind } from '../content/run-table-types.ts';
import type { Content, SkillElement } from '../content/types.ts';
import { elementTaken } from './element.ts';
import { shapedHere } from './run-state.ts';
import type { RunPin, RunSetup } from './run-types.ts';
import type { MonsterState, World } from './types.ts';

export function wardenKind(content: Content, setup: Pick<RunSetup, 'zone' | 'depth' | 'pins'>): WardenKind | null {
  const kinds: readonly WardenKind[] = content.runTable.wardens ?? [];
  const ground: number = content.runTable.levels.indexOf(setup.zone);
  if (ground < 0 || kinds.length === 0 || setup.pins.some((pin: RunPin): boolean => pin.condition === content.runTable.forge.condition)) return null;
  return kinds[(ground + setup.depth) % kinds.length] ?? null;
}

export function wardenKindOf(world: World, monster: MonsterState): WardenKind | null {
  if (world.runTrial === null || world.runTrial.wardenId !== monster.id) return null;
  const setup: RunSetup | null = shapedHere(world);
  return setup === null ? null : wardenKind(world.content, setup);
}

export function wardenTaken(world: World, target: MonsterState, element: SkillElement): number {
  const kind: WardenKind | null = wardenKindOf(world, target);
  return kind === null ? 1 : elementTaken(kind.affinity, element);
}
