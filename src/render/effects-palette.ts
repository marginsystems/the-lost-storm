import { Color } from 'three';

export const BONE: Color = new Color(0xe9e2cf);
export const BLOOD: Color = new Color(0xff3b2a);
export const EMBER: Color = new Color(0xff8a2e);
export const LEVEL_GOLD: Color = new Color(0xffc265);
export const DUST: Color = new Color(0x2a3442);
export const TELEGRAPH: Color = new Color(0xc65a4a);
export const WHITE: Color = new Color(0xffffff);
export const ROOT: Color = new Color(0x5d7a52);

export function createColorCache(): (hex: string) => Color {
  const colors: Map<string, Color> = new Map<string, Color>();
  return (hex: string): Color => {
    const cached: Color | undefined = colors.get(hex);
    if (cached !== undefined) return cached;
    const created: Color = new Color(hex);
    colors.set(hex, created);
    return created;
  };
}
