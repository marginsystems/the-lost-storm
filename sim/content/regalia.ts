export const CRESTS = ['bell', 'scales', 'snowflake', 'candle', 'keys', 'sun', 'anchor', 'quill', 'pipes', 'bolt', 'nautilus', 'mirror'] as const;
export type Crest = (typeof CRESTS)[number];
export const MANTLE_CUTS = ['stalker', 'archer', 'chanter', 'reaver', 'breaker', 'sovereign', 'rime', 'dial'] as const;
export type MantleCut = (typeof MANTLE_CUTS)[number];
export const VAULTS = ['kiln', 'glacier', 'sluice', 'folio'] as const;
export type Vault = (typeof VAULTS)[number];
export const VAULT_RADIUS: number = 1.65;
