import type { WearRegion } from '../../sim/content/wear-types.ts';

export const GHOST_LAYERS = { clothes: -0.2, skin: -0.1, hair: 0 } as const;

export function bodyLayer(mesh: string): number {
  return mesh.startsWith('hair') ? GHOST_LAYERS.hair : GHOST_LAYERS.skin;
}

export function wornLayer(region: WearRegion): number {
  return region === 'hair' || region === 'beard' ? GHOST_LAYERS.hair : GHOST_LAYERS.clothes;
}
