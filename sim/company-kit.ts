import { COMPANY_SLOTS, type Companion } from './company.ts';
import { emptyEquipment } from './items.ts';
import type { Equipment } from './world/types.ts';

const STARTERS: Readonly<Record<string, readonly string[]>> = {
  ash: ['woodsman_hatchet', 'iron_helm', 'ringmail_hauberk', 'gravedigger_breeches', 'mudcaked_boots'],
  pip: ['warden_shortsword', 'wayfarer_hood', 'drowned_leathers', 'stalker_leggings', 'strider_boots'],
  vesper: ['driftwood_staff', 'circlet', 'penitent_robe', 'marsh_breeches', 'traveller_boots'],
  rook: ['tempest_greatsword', 'great_helm', 'squall_plate', 'traveller_trousers', 'mudcaked_boots'],
};

export function companyOutfit(member: Companion): Equipment {
  const outfit: Equipment = emptyEquipment();
  COMPANY_SLOTS.forEach((slot, index: number): void => {
    const base: string | undefined = STARTERS[member.id]?.[index];
    outfit[slot] = member.gear[slot] ?? (base === undefined ? null : { base, uid: 0, rarity: 'common', level: 1, affixes: [], ledger: null });
  });
  return outfit;
}
