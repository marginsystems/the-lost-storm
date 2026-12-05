import { Color, Vector4 } from 'three';
import type { IUniform } from 'three';
import type { WearAccent, WearableDef } from '../../sim/content/types.ts';

interface WearMarkUniforms {
  readonly uWearAccent: IUniform<Color>;
  readonly uWearMark: IUniform<Vector4>;
}

export const WEAR_MARK_HEADER: string = 'uniform vec3 uWearAccent;\nuniform vec4 uWearMark;';

export const WEAR_MARK_LIGHT: string = [
  '#ifdef USE_MAP',
  'vec2 wearGlyph = abs((vMapUv - uWearMark.xy) / uWearMark.zw);',
  'float wearFacets = wearGlyph.x + wearGlyph.y;',
  'float wearFeather = max(fwidth(wearFacets), 0.06);',
  'float wearEtch = (1.0 - smoothstep(0.78, 0.78 + wearFeather, wearFacets)) * smoothstep(0.44, 0.44 + wearFeather, wearFacets);',
  'float wearSpark = 1.0 - smoothstep(0.08, 0.08 + wearFeather, wearFacets);',
  'totalEmissiveRadiance += uWearAccent * max(wearEtch, wearSpark);',
  '#endif',
].join('\n');

export function wearAccentFor(def: WearableDef | undefined, materialName: string): WearAccent | undefined {
  if (def === undefined || def.accent === undefined) return undefined;
  const accent: WearAccent = def.accent;
  const surface: string | undefined = def.surfaces[accent.material];
  return materialName === accent.material || (surface !== undefined && materialName === `${surface}:solid`) ? accent : undefined;
}

export function markUniforms(accent: WearAccent | undefined): WearMarkUniforms | null {
  if (accent === undefined || accent.mark === null) return null;
  const { u, v, halfWidth, halfHeight } = accent.mark;
  return {
    uWearAccent: { value: new Color(accent.color).multiplyScalar(accent.strength) },
    uWearMark: { value: new Vector4(u, v, halfWidth, halfHeight) },
  };
}
