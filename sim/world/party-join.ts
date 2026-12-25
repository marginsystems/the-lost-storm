import type { Vec2 } from '../math.ts';
import type { SaveData } from '../save.ts';
import { refreshHero } from './character.ts';
import { freshPlayer } from './create.ts';
import { settleQuests, startQuests } from './quests.ts';
import { endTailwind } from './tailwind.ts';
import type { GroundItem, PartyState, PlayerState, World } from './types.ts';

export function joinParty(world: World, save: SaveData | null, at: Vec2): PlayerState {
  if (world.party === null) for (const ground of world.ground) if (ground.kept) ground.owner = world.player.id;
  const party: PartyState = world.party ?? { members: [world.player.id] };
  world.party = party;
  const joined: PlayerState = { ...freshPlayer(world.content, save, save?.hero ?? null), id: world.nextId, party: world.player.party, pos: { x: at.x, z: at.z } };
  world.nextId += 1;
  if (!joined.visited.includes(world.zone.id)) joined.visited.push(world.zone.id);
  settleQuests(world, joined);
  startQuests(world, joined);
  refreshHero(world, joined);
  joined.life = joined.maxLife;
  joined.mana = joined.stats.maxMana;
  world.heroes.push(joined);
  party.members.push(joined.id);
  return joined;
}

export function leaveParty(world: World, heroId: number): void {
  const party: PartyState | null = world.party;
  if (party === null || heroId === world.player.id) return;
  const leaver: PlayerState | undefined = world.heroes.find((hero: PlayerState): boolean => hero.id === heroId);
  if (leaver !== undefined) endTailwind(world, 'left', leaver);
  party.members.splice(0, party.members.length, ...party.members.filter((id: number): boolean => id !== heroId));
  world.heroes.splice(0, world.heroes.length, ...world.heroes.filter((hero: PlayerState): boolean => hero.id !== heroId));
  world.ground = world.ground.filter((item: GroundItem): boolean => !item.kept || item.owner !== heroId);
  for (const ground of world.ground.filter((item: GroundItem): boolean => item.owner === heroId)) delete ground.owner;
}
