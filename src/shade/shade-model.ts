import { LIVE_ZONE } from '../backend/live-protocol.ts';
import type { World } from '../../sim/world/types.ts';
import type { MinionBrain, MinionOrder, MinionState } from '../../sim/world/minion-types.ts';
import { echoBrain } from '../../sim/rl/echo-mind.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { readShadeNet } from '../../sim/rl/shade-net.ts';

declare const BUNDLED_SHADE_WEIGHTS: string;

export function shippedShadeBrain(encoded: string = BUNDLED_SHADE_WEIGHTS): MinionBrain {
  const bytes: Uint8Array = Uint8Array.from(atob(encoded), (character: string): number => character.charCodeAt(0));
  const net: ShadeNet = readShadeNet(bytes);
  const combatBrain: MinionBrain = echoBrain(net);
  return (world: World, minion: MinionState): MinionOrder | null => world.zone.id === LIVE_ZONE ? null : combatBrain(world, minion);
}
