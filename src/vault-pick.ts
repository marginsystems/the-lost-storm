import { VAULT_RADIUS } from '../sim/content/regalia.ts';
import type { ZoneProp } from '../sim/content/types.ts';
import { distance } from '../sim/math.ts';
import type { ReadonlyVec2 } from '../sim/math.ts';
import type { NpcState, World } from '../sim/world/types.ts';

export const VAULT_PICK = {
  lidHeight: 1.05,
  edge: 0.15,
} as const;

export type GroundAtHeight = (height: number) => ReadonlyVec2 | null;

function sealed(world: World, prop: ZoneProp): boolean {
  return prop.vault !== undefined && world.player.flags[prop.vault.seal] !== 'yes';
}

export function vaultKeeperAt(world: World, ground: ReadonlyVec2 | null, atHeight: GroundAtHeight): NpcState | null {
  const vault: ZoneProp | undefined = world.zone.props.find((prop: ZoneProp): boolean => sealed(world, prop));
  if (vault === undefined) return null;
  const keeper: NpcState | undefined = world.npcs.find((npc: NpcState): boolean => npc.def.tends === 'vault');
  if (keeper === undefined) return null;
  const touches = (point: ReadonlyVec2 | null): boolean => point !== null && distance(point, vault) <= VAULT_RADIUS + VAULT_PICK.edge;
  return touches(ground) || touches(atHeight(VAULT_PICK.lidHeight)) ? keeper : null;
}
