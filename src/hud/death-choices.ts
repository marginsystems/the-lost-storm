import { partyMembers } from '../../sim/world/party.ts';
import type { RespawnChoice, World } from '../../sim/world/types.ts';
import { townZone } from '../../sim/world/zones.ts';

export function choiceOffered(world: World, choice: RespawnChoice): boolean {
  switch (choice) {
    case 'checkpoint':
      return true;
    case 'town':
      return partyMembers(world).length < 2 && (world.zone.kind === 'town' || world.player.visited.includes(townZone(world.content).id));
  }
  return false;
}
