import type { IUniform, MeshStandardMaterial } from 'three';
import { Color, Vector4 } from 'three';
import { DEFAULT_APPEARANCE, type HeroAppearance } from '../../sim/appearance.ts';
import type { WearRegion } from '../../sim/content/types.ts';
import { key } from '../../sim/text/translate.ts';
import { isBareSkin } from './bare-skin.ts';

export interface AppearanceSwatch {
  readonly label: string;
  readonly color: string;
}

interface SkinSwatch extends AppearanceSwatch {
  readonly scale: Color;
}

export const SKIN_SWATCHES: readonly SkinSwatch[] = [
  { label: key('Original'), color: '#c39271', scale: new Color(1, 1, 1) },
  { label: key('Fair'), color: '#e3b99a', scale: new Color(1.5, 1.54, 1.65) },
  { label: key('Bronze'), color: '#b78462', scale: new Color(0.93, 0.72, 0.62) },
  { label: key('Deep'), color: '#79503f', scale: new Color(0.56, 0.44, 0.40) },
  { label: key('Olive'), color: '#b89667', scale: new Color(0.96, 0.89, 0.66) },
  { label: key('Umber'), color: '#95664d', scale: new Color(0.73, 0.57, 0.49) },
];

export const HAIR_SWATCHES: readonly AppearanceSwatch[] = [
  { label: key('Original'), color: '#66503d' },
  { label: key('Black'), color: '#302b2d' },
  { label: key('Auburn'), color: '#995439' },
  { label: key('Ash Blond'), color: '#baa174' },
  { label: key('Copper'), color: '#bb653b' },
  { label: key('Silver'), color: '#999da7' },
];

export const EYE_SWATCHES: readonly AppearanceSwatch[] = [
  { label: key('Original'), color: '#6f4a2c' },
  { label: key('Amber'), color: '#a7753e' },
  { label: key('Moss'), color: '#6b8150' },
  { label: key('Slate Blue'), color: '#658da7' },
  { label: key('Hazel'), color: '#8a8c51' },
  { label: key('Gray'), color: '#9898a0' },
];

const HAIR_DYES: readonly Color[] = HAIR_SWATCHES.map((swatch: AppearanceSwatch): Color => new Color(swatch.color).multiplyScalar(1.6));
const IRIS_DYES: readonly Color[] = EYE_SWATCHES.map((swatch: AppearanceSwatch): Color => new Color(swatch.color));
const EYE_MAP: string = '#include <map_fragment>';
const IRIS_FRAGMENT: string = [
  EYE_MAP,
  '#ifdef USE_MAP',
  '  vec2 irisUv = ( vMapUv - vec2( 0.518, 0.502 ) ) / vec2( 0.125, 0.113 );',
  '  if ( uHeroIris.w > 0.0 ) {',
  '    float irisField = 1.0 - smoothstep( 0.55, 1.0, length( irisUv ) );',
  '    float irisLight = max( sampledDiffuseColor.r, max( sampledDiffuseColor.g, sampledDiffuseColor.b ) );',
  '    float irisInk = smoothstep( 0.014, 0.032, irisLight ) * ( 1.0 - smoothstep( 0.15, 0.28, irisLight ) );',
  '    vec3 irisColor = uHeroIris.rgb * ( 0.33 + irisLight * 2.8 );',
  '    if ( uPortraitEyes ) {',
  '      irisField = 1.0 - smoothstep( 0.65, 0.76, length( irisUv ) );',
  '      irisInk = smoothstep( 0.28, 0.35, length( irisUv ) );',
  '      irisColor = uHeroIris.rgb * ( 0.08 + 4.1 * irisLight );',
  '    }',
  '    diffuseColor.rgb = mix( diffuseColor.rgb, irisColor, irisField * irisInk * uHeroIris.w );',
  '  }',
  '  if ( uPortraitEyes ) {',
  '    float radius = length( irisUv );',
  '    float rim = smoothstep( 0.57, 0.76, radius ) * ( 1.0 - smoothstep( 0.76, 0.90, radius ) );',
  '    float light = smoothstep( 0.1, 0.7, irisUv.y ) * ( 1.0 - smoothstep( 0.52, 0.8, radius ) );',
  '    float glint = 1.0 - smoothstep( 0.065, 0.185, length( irisUv + vec2( 0.18, 0.23 ) ) );',
  '    diffuseColor.rgb *= 1.0 - 0.27 * rim + 0.36 * light;',
  '    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1.0, 0.98, 0.94 ), 0.86 * glint );',
  '  }',
  '#endif',
].join('\n');

export interface AppearanceShader {
  readonly uniforms: Record<string, IUniform<unknown>>;
  fragmentShader: string;
}

export interface AppearanceMaterials {
  set(appearance: HeroAppearance): void;
  add(material: MeshStandardMaterial, region?: WearRegion): void;
  remove(material: MeshStandardMaterial): void;
  bindEyes(shader: AppearanceShader): void;
}

interface TintTarget {
  readonly base: Color;
  readonly kind: 'skin' | 'hair' | 'brow';
}

export function hasCustomIris(material: MeshStandardMaterial): boolean {
  return material.name === 'MI_Eyes' && material.map !== null;
}

export function createAppearanceMaterials(initial: HeroAppearance = DEFAULT_APPEARANCE, portraitEyes: boolean = false): AppearanceMaterials {
  let appearance: HeroAppearance = initial;
  const targets: Map<MeshStandardMaterial, TintTarget> = new Map();
  const iris: IUniform<Vector4> = { value: new Vector4(0, 0, 0, 0) };
  const updateIris = (): void => {
    const dye: Color | undefined = IRIS_DYES[appearance.eyeColor];
    if (dye === undefined || appearance.eyeColor === 0) iris.value.set(0, 0, 0, 0);
    else iris.value.set(dye.r, dye.g, dye.b, 1);
  };
  const tint = (material: MeshStandardMaterial, target: TintTarget): void => {
    const color: Color = material.color.copy(target.base);
    if (target.kind === 'skin') {
      const multiplier: Color | undefined = SKIN_SWATCHES[appearance.skinTone]?.scale;
      if (multiplier !== undefined && appearance.skinTone !== 0) color.multiply(multiplier);
      return;
    }
    const dye: Color | undefined = HAIR_DYES[appearance.hairColor];
    if (dye !== undefined && appearance.hairColor !== 0) color.copy(dye).multiplyScalar(target.kind === 'brow' ? 0.53 : 1);
  };
  updateIris();
  return {
    set(next: HeroAppearance): void {
      if (appearance.skinTone === next.skinTone && appearance.hairColor === next.hairColor && appearance.eyeColor === next.eyeColor) return;
      appearance = next;
      updateIris();
      for (const [material, target] of targets) tint(material, target);
    },
    add(material: MeshStandardMaterial, region?: WearRegion): void {
      let kind: TintTarget['kind'];
      if (isBareSkin(material.name)) kind = 'skin';
      else if (material.name === 'brows') kind = 'brow';
      else if ((region === 'hair' || region === 'beard') && (material.name === 'MI_Hair_1' || material.name === 'MI_Hair_2')) kind = 'hair';
      else return;
      const target: TintTarget = { base: material.color.clone(), kind };
      targets.set(material, target);
      tint(material, target);
    },
    remove(material: MeshStandardMaterial): void {
      targets.delete(material);
    },
    bindEyes(shader: AppearanceShader): void {
      shader.uniforms['uHeroIris'] = iris;
      shader.uniforms['uPortraitEyes'] = { value: portraitEyes };
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform bool uPortraitEyes;\nuniform vec4 uHeroIris;\nvoid main() {').replace(EYE_MAP, IRIS_FRAGMENT);
    },
  };
}
