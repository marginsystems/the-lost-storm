export const MAGE_RIG: string = 'hero_mage';

export const MAGE_LOOKS = [
  { id: 'ember', label: 'Ember' },
  { id: 'frostveil', label: 'Frostveil' },
  { id: 'briarwatch', label: 'Briarwatch' },
  { id: 'crimson-vow', label: 'Crimson Vow' },
  { id: 'tideglass', label: 'Tideglass' },
  { id: 'ash-rose', label: 'Ash Rose' },
  { id: 'gilded-dusk', label: 'Gilded Dusk' },
  { id: 'obsidian', label: 'Obsidian' },
] as const;

export type MageLookId = (typeof MAGE_LOOKS)[number]['id'];
export type MageLook = (typeof MAGE_LOOKS)[number];

export function findMageLook(value: unknown): MageLook | undefined {
  return MAGE_LOOKS.find((look: MageLook): boolean => look.id === value);
}

export function mageLook(value?: unknown): MageLook {
  return findMageLook(value) ?? MAGE_LOOKS[0];
}

export function stepMageLook(value: MageLookId | undefined, change: -1 | 1): MageLookId {
  const at: number = MAGE_LOOKS.indexOf(mageLook(value));
  return MAGE_LOOKS[(at + change + MAGE_LOOKS.length) % MAGE_LOOKS.length]?.id ?? MAGE_LOOKS[0].id;
}
