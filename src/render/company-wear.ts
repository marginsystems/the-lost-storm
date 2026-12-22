import { companyOutfit } from '../../sim/company-kit.ts';
import type { Companion } from '../../sim/company.ts';
import type { Content } from '../../sim/content/types.ts';
import { frameOf, heroBase, lookOf, wearKey, type CharacterNeeds, type Look } from '../../sim/wear.ts';
import { findHero } from '../../sim/world/heroes.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World } from '../../sim/world/types.ts';
import { hasWear, type CharacterLibrary, type RigInstance } from './character-loader.ts';
import { heroRig } from '../../sim/hero.ts';
import type { PlayerState } from '../../sim/world/types.ts';

type Fighter = Pick<MinionState, 'def' | 'ownerId' | 'member' | 'weaponBase'>;

export function minionRig(content: Content, world: World, minion: Pick<Fighter, 'def' | 'ownerId'>): string {
  if (minion.def.look.rig !== null) return minion.def.look.rig;
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  return heroRig(content, owner?.hero ?? world.player.hero);
}

function outfit(content: Content, rig: string, member: Companion, remoteWeapon: string | null | undefined): Look {
  const gear = companyOutfit(member);
  const worn = remoteWeapon === null || remoteWeapon === undefined ? gear : { ...gear, weapon: { base: remoteWeapon } };
  return lookOf(content, rig, heroBase(content, rig), worn);
}

export function companyNeeds(world: World, called: readonly Fighter[] = []): CharacterNeeds {
  const rigs = new Set<string>();
  const wearables = new Set<string>();
  const attachments = new Set<string>();
  for (const fighter of [...world.minions.filter((minion: MinionState): boolean => minion.companyHome !== undefined), ...called]) {
    const member = findHero(world, fighter.ownerId)?.company[fighter.member];
    if (member === undefined) continue;
    const id = minionRig(world.content, world, fighter);
    rigs.add(id);
    const look = outfit(world.content, id, member, fighter.ownerId === world.player.id ? null : fighter.weaponBase);
    for (const key of look.wearables) wearables.add(wearKey(frameOf(world.content, id), key));
    for (const key of look.held) attachments.add(key);
  }
  return { rigs, wearables, attachments };
}

export function companyLook(world: World, fighter: Fighter): string {
  const member: Companion | undefined = findHero(world, fighter.ownerId)?.company[fighter.member];
  if (member === undefined) return '';
  const look: Look = outfit(world.content, minionRig(world.content, world, fighter), member, fighter.ownerId === world.player.id ? null : fighter.weaponBase);
  return [look.wearables, look.hidden, look.held].map((ids: readonly string[]): string => ids.join('|')).join('#');
}

export function dressCompany(world: World, fighter: Fighter, library: CharacterLibrary, rig: RigInstance): boolean {
  const member = findHero(world, fighter.ownerId)?.company[fighter.member];
  if (member === undefined) return false;
  const look = outfit(world.content, rig.def.id, member, fighter.ownerId === world.player.id ? null : fighter.weaponBase);
  if (!hasWear(library, rig.def.frame, look.wearables, look.held)) return false;
  rig.setGear(look.held);
  rig.setWear(look.wearables, look.hidden);
  return true;
}
