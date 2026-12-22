import type { VaultState } from '../content/condition-types.ts';
import type { Condition, ObjectiveDef, QuestDef, ZoneDef, ZoneProp } from '../content/types.ts';
import type { PlayerState, World } from './types.ts';

export type VaultLock = NonNullable<ZoneProp['vault']>;

interface Search {
  readonly quest: QuestDef;
  readonly step: number;
}

export function zoneVault(zone: ZoneDef): VaultLock | null {
  return zone.props.find((prop: ZoneProp): boolean => prop.vault !== undefined)?.vault ?? null;
}

function asksFor(when: readonly Condition[], flag: string): boolean {
  return when.some((entry: Condition): boolean => entry.type === 'flag' && entry.flag === flag && !entry.not);
}

function searchFor(world: World, seal: string): Search | null {
  for (const quest of world.content.quests.values()) {
    const step: number = quest.objectives.findIndex((objective: ObjectiveDef): boolean => asksFor(objective.when, seal));
    if (step >= 0) return { quest, step };
  }
  return null;
}

function noteLiesHere(zone: ZoneDef, quest: QuestDef): boolean {
  return zone.props.some((prop: ZoneProp): boolean => prop.discovery !== undefined && asksFor(quest.when, prop.discovery.flag));
}

export function vaultState(world: World, vault: VaultLock, hero: PlayerState = world.player): VaultState {
  if (hero.flags[vault.seal] === 'yes') return 'open';
  const search: Search | null = searchFor(world, vault.seal);
  if (search === null) return 'ready';
  const reached: number | undefined = hero.quests[search.quest.id];
  if (reached === undefined) return noteLiesHere(world.zone, search.quest) ? 'here' : 'elsewhere';
  return reached < search.step ? 'twin' : 'ready';
}
