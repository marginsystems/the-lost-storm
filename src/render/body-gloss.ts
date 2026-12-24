import type { IUniform } from 'three';
import { Vector4 } from 'three';
import type { BodyGloss } from '../../sim/content/coat-types.ts';

export const BODY_GLOSS = {
  floor: 0.004,
  raw: { from: 0.55, full: 1.3, shadow: [0.006, 0.02] },
  cool: { from: -0.12, full: 0.16, bright: [0.05, 0.13] },
  dark: [0.006, 0.02],
  gilt: { warm: [0.62, 0.95], yellow: [0.12, 0.3], bright: [0.05, 0.12], rough: 0.34 },
  mottle: { pitch: 70, depth: 0.16, fade: [0.45, 1.1] },
} as const;

export interface GlossUniforms {
  readonly uGloss: IUniform<Vector4>;
}

export function glossUniforms(gloss: BodyGloss | undefined): GlossUniforms {
  return { uGloss: { value: gloss === undefined ? new Vector4(0, 0, 0, 0) : new Vector4(gloss.cloth, gloss.skin, gloss.raw, gloss.gilt) } };
}

function glsl(value: number): string {
  return value.toFixed(3);
}

function rise([from, full]: readonly [number, number], value: string): string {
  return `smoothstep(${glsl(from)}, ${glsl(full)}, ${value})`;
}

const { raw, cool, dark, gilt, mottle } = BODY_GLOSS;

export const GLOSS_DECLARE: string = 'uniform vec4 uGloss;';

export const GLOSS_SHADE: string = [
  `  float glossFade = 1.0 - ${rise(mottle.fade, `length(fwidth(vDread)) * ${glsl(mottle.pitch)}`)};`,
  '  if (uGloss.x > 0.0) {',
  '    float glossLuma = dot(innerSkin, vec3(0.3, 0.59, 0.11));',
  `    float glossDeep = glossLuma + ${glsl(BODY_GLOSS.floor)};`,
  `    float glossRaw = ${rise([raw.from, raw.full], '(innerSkin.r - max(innerSkin.g, innerSkin.b)) / glossDeep')} * ${rise(raw.shadow, 'glossLuma')};`,
  `    float glossCool = ${rise([cool.from, cool.full], '(innerSkin.b - innerSkin.r) / glossDeep')} * (1.0 - ${rise(cool.bright, 'glossLuma')});`,
  `    float glossCloth = max(glossCool, 1.0 - ${rise(dark, 'glossLuma')}) * (1.0 - glossRaw);`,
  `    float glossGilt = ${rise(gilt.warm, '(innerSkin.r - innerSkin.b) / glossDeep')} * ${rise(gilt.yellow, '(innerSkin.g - innerSkin.b) / glossDeep')} * ${rise(gilt.bright, 'glossLuma')} * (1.0 - glossRaw) * uGloss.w;`,
  '    float glossRough = mix(mix(uGloss.y, uGloss.z, glossRaw), uGloss.x, glossCloth);',
  `    glossRough += (woundNoise(vDread * ${glsl(mottle.pitch)}) - 0.5) * ${glsl(mottle.depth)} * glossFade;`,
  `    roughnessFactor = clamp(mix(glossRough, ${glsl(gilt.rough)}, glossGilt), 0.0, 1.0);`,
  '    metalnessFactor = max(metalnessFactor, glossGilt);',
  '  }',
].join('\n');
