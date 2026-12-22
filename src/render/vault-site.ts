import type { Vault } from '../../sim/content/regalia.ts';
import type { ZoneDef, ZoneProp } from '../../sim/content/types.ts';

const STONE: string = 'ashlar';

const FITTINGS: Readonly<Record<Vault, Readonly<Record<string, string>>>> = {
  kiln: { iron: 'iron', brass: 'bronze', monument: 'ashlar' },
  glacier: { iron: 'worn_steel', brass: 'bronze', ice: 'vault_ice' },
  sluice: { iron: 'rusted_iron', brass: 'bronze', wood: 'wet_planks' },
  folio: { iron: 'iron', brass: 'bronze', hide: 'leather', cloth: 'burlap_red', page: 'bone' },
};

export function vaultModel(form: Vault): string {
  return `models/world/vault_${form}.glb`;
}

export function vaultDress(zone: ZoneDef, form: Vault): Readonly<Record<string, string>> {
  const stone: string = zone.markerSurfaces['stone'] ?? STONE;
  return { monument: stone, ...FITTINGS[form], stone };
}

export function vaultForms(zone: ZoneDef): Set<Vault> {
  return new Set<Vault>(zone.props.flatMap((prop: ZoneProp): Vault[] => (prop.vault === undefined ? [] : [prop.vault.form])));
}
