import { zoneGrid } from '../nav/marker-bodies.ts';
import { raiseProps } from './moment-ground.ts';
import { raiseShore } from './shore-props.ts';
import type { World } from './types.ts';

export function openVault(world: World, flag: string): void {
  if (world.player.flags[flag] !== 'yes' || !world.zone.props.some((p): boolean => p.vault?.seal === flag)) return;
  world.grid = zoneGrid(world.content, world.zone, world.player.flags);
  if (world.shoreBlocks !== null) {
    world.shoreBlocks = null;
    raiseShore(world);
  }
  for (const moment of world.moments) {
    if (moment.blocks === null) continue;
    moment.blocks = null;
    raiseProps(world, moment);
  }
}
