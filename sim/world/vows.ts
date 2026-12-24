import type { DeepVow, VowTier } from '../content/vow-types.ts';
import { refreshPlayer } from './character.ts';
import { shapedHere } from './run-state.ts';
import { openTiers, sameVows, swornVows } from './vow-rules.ts';
import type { Actor, World } from './types.ts';

export const VOW = { grace: 1.5 } as const;

export function vowsHere(world: World): readonly DeepVow[] {
  return world.setAside !== null || shapedHere(world) === null ? [] : swornVows(world.content, world.run);
}

export function stepVows(world: World): void {
  if (sameVows(world.player.powers.sworn ?? [], vowsHere(world))) return;
  refreshPlayer(world);
}

export function swear(world: World, id: string): boolean {
  if (world.service?.kind !== 'descent') return false;
  const tier: VowTier | undefined = openTiers(world.content, world.run).find((entry: VowTier): boolean => entry.choices.some((vow: DeepVow): boolean => vow.id === id));
  const held: readonly string[] = world.run.vows ?? [];
  if (tier === undefined || held.includes(id)) return false;
  world.run.vows = [...held.filter((other: string): boolean => !tier.choices.some((vow: DeepVow): boolean => vow.id === other)), id];
  return true;
}

export function standsAgain(world: World, target: Actor): boolean {
  if (target !== world.player || world.run.stood === true) return false;
  const share: number = Math.max(0, ...vowsHere(world).map((vow: DeepVow): number => vow.standsUp));
  if (share === 0) return false;
  world.run.stood = true;
  target.life = Math.max(1, Math.round(target.maxLife * share));
  target.invulnerable = Math.max(target.invulnerable, VOW.grace);
  world.events.push({ type: 'stood_again', hero: target.id, pos: { x: target.pos.x, z: target.pos.z } });
  return true;
}
