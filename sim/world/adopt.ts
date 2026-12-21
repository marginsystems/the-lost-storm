import { createWorld } from './create.ts';
import type { WorldOptions } from './create.ts';
import type { MinionBrain } from './minion-types.ts';
import type { PlayerState, World } from './types.ts';

export function adoptWorld(into: World, options: WorldOptions): void {
  const from: World = createWorld(into.content, { ...options, firstId: into.nextId });
  const player: PlayerState = into.player;
  const exploredRevision: number = player.exploredRevision + from.player.exploredRevision + 1;
  const brain: MinionBrain | null = into.minionBrain;
  delete player.appearance;
  Object.assign(player, from.player, { exploredRevision });
  into.heroes.splice(0, into.heroes.length, ...from.heroes.map((hero: PlayerState): PlayerState => (hero === from.player ? player : hero)));
  Object.assign(into, { ...from, player, heroes: into.heroes, minionBrain: brain });
}
