import type { IUniform } from 'three';
import { Color, Vector3, Vector4 } from 'three';
import type { InnerLight } from '../../sim/content/rig-types.ts';

export const INNER_LIGHT = {
  asleep: 0.3,
  steady: 1,
  shadow: 0.25,
  relief: 1.5,
  turned: 0.3,
  faced: 1.35,
  cut: 1.8,
  soak: 0.82,
  edge: 0.03,
  tintFloor: 0.02,
  breath: 0.14,
  period: 2.4,
  acrossX: 1.7,
  acrossZ: 2.3,
  crystal: {
    across: [0.86, 0.31, -0.41],
    along: [-0.113, 0.391, 0.101],
    through: [0.38, -0.2, 0.9],
    warp: 0.38,
    tilt: 2.3,
    polish: 4.4,
    deep: 0.05,
    bright: 2.7,
    seam: 0.05,
    line: 0.16,
    rim: 0.45,
    gain: 0.8,
    white: 0.18,
    whiteFrom: 1.3,
    pureUntil: 1.9,
  },
} as const;

export interface InnerUniforms {
  readonly uInnerPaint: IUniform<Vector3>;
  readonly uInnerCut: IUniform<Vector4>;
  readonly uInnerCore: IUniform<Vector3>;
  readonly uInnerColor: IUniform<Color>;
  readonly uInnerClock: IUniform<number>;
}

export function litWith(light: InnerLight | undefined, color: string | undefined): InnerLight | undefined {
  return light === undefined || color === undefined ? light : { ...light, color };
}

export const INNER_CLOCK: IUniform<number> = { value: 0 };

export function stepInnerClock(dt: number): void {
  INNER_CLOCK.value = (INNER_CLOCK.value + (dt / INNER_LIGHT.period) * Math.PI * 2) % (Math.PI * 2);
}

export function innerUniforms(light: InnerLight | undefined): InnerUniforms {
  if (light === undefined) return { uInnerPaint: { value: new Vector3() }, uInnerCut: { value: new Vector4(1, 2, 0, 0) }, uInnerCore: { value: new Vector3(1, 1, 0) }, uInnerColor: { value: new Color(0, 0, 0) }, uInnerClock: INNER_CLOCK };
  return {
    uInnerPaint: { value: new Vector3(...light.paint) },
    uInnerCut: { value: new Vector4(light.from, light.full, light.low, light.high) },
    uInnerCore: { value: new Vector3(light.core, light.coreGain, light.facets ?? 0) },
    uInnerColor: { value: new Color(light.color).multiplyScalar(light.strength) },
    uInnerClock: INNER_CLOCK,
  };
}

export const INNER_VERTEX_DECLARE: string = 'uniform float uInnerClock;\nvarying float vInnerBreath;';

export const INNER_VERTEX: string = `vInnerBreath = 1.0 + ${INNER_LIGHT.breath.toFixed(3)} * sin(uInnerClock + modelMatrix[3].x * ${INNER_LIGHT.acrossX.toFixed(3)} + modelMatrix[3].z * ${INNER_LIGHT.acrossZ.toFixed(3)});`;

function glsl(value: number): string {
  return value.toFixed(3);
}

function vec3(values: readonly number[]): string {
  return `vec3(${values.map(glsl).join(', ')})`;
}

const { crystal } = INNER_LIGHT;

export const INNER_DECLARE: string = [
  'uniform vec3 uInnerPaint;',
  'uniform vec4 uInnerCut;',
  'uniform vec3 uInnerCore;',
  'uniform vec3 uInnerColor;',
  'uniform float uInnerLevel;',
  'varying float vInnerBreath;',
  'float innerHash(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
  'float innerCrystal(vec3 at, vec3 facing) {',
  `  vec3 cut = vec3(dot(at, ${vec3(crystal.across)}), dot(at, ${vec3(crystal.along)}), dot(at, ${vec3(crystal.through)}));`,
  `  cut += ${glsl(crystal.warp)} * vec3(sin(cut.y * 2.7 + cut.z), sin(cut.x * 1.9), sin(cut.x * 2.3 + 1.0));`,
  '  vec3 cell = floor(cut);',
  '  vec3 run = cut - cell;',
  `  vec3 plane = normalize(facing + vec3(innerHash(cell) - 0.5, innerHash(cell.yzx + vec3(7.0, 0.0, 0.0)) - 0.5, 0.0) * ${glsl(crystal.tilt)});`,
  `  float shine = pow(clamp(plane.z, 0.0, 1.0), ${glsl(crystal.polish)});`,
  `  float seam = 1.0 - smoothstep(0.0, ${glsl(crystal.seam)}, min(run.x, run.z));`,
  '  float turned = 1.0 - clamp(facing.z, 0.0, 1.0);',
  `  return mix(${glsl(crystal.deep)}, ${glsl(crystal.bright)}, shine) * (0.7 + 0.6 * run.x) * ${glsl(crystal.gain)} + seam * ${glsl(crystal.line)} + turned * turned * ${glsl(crystal.rim)};`,
  '}',
].join('\n');

export const INNER_SHADE: string = [
  `  vec3 innerSkin = diffuseColor.rgb / max(diffuse, vec3(${INNER_LIGHT.tintFloor.toFixed(3)}));`,
  `  float innerRelief = ${INNER_LIGHT.shadow.toFixed(3)} + ${INNER_LIGHT.relief.toFixed(3)} * max(innerSkin.r, max(innerSkin.g, innerSkin.b));`,
  `  float innerLimb = smoothstep(uInnerCore.x, uInnerCore.x + ${INNER_LIGHT.edge.toFixed(3)}, abs(vDread.x));`,
  '  float innerCore = mix(uInnerCore.y, 1.0, innerLimb);',
  `  float innerBand = smoothstep(uInnerCut.z - ${INNER_LIGHT.edge.toFixed(3)}, uInnerCut.z, vDread.y) * (1.0 - smoothstep(uInnerCut.w, uInnerCut.w + ${INNER_LIGHT.edge.toFixed(3)}, vDread.y));`,
  '  float innerMask = smoothstep(uInnerCut.x, uInnerCut.y, dot(innerSkin, uInnerPaint)) * innerBand;',
  `  float innerFacet = mix(${INNER_LIGHT.turned.toFixed(3)}, ${INNER_LIGHT.faced.toFixed(3)}, pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${INNER_LIGHT.cut.toFixed(3)}));`,
  '  vec3 innerHue = uInnerColor;',
  '  if (uInnerCore.z > 0.0 && innerMask * innerLimb > 0.0) {',
  '    float innerCutLight = innerCrystal(vDread * uInnerCore.z, normal);',
  '    float innerPeak = max(uInnerColor.r, max(uInnerColor.g, uInnerColor.b));',
  `    vec3 innerStone = uInnerColor * mix(uInnerColor / max(innerPeak, 0.001), vec3(1.0), min(1.0, innerCutLight / ${glsl(crystal.pureUntil)})) + innerPeak * ${glsl(crystal.white)} * max(0.0, innerCutLight - ${glsl(crystal.whiteFrom)});`,
  '    innerHue = mix(innerHue, innerStone, innerLimb);',
  '    innerFacet = mix(innerFacet, innerCutLight, innerLimb);',
  '  }',
  '  totalEmissiveRadiance += innerHue * (innerMask * innerRelief * innerFacet * innerCore * uInnerLevel * vInnerBreath);',
  `  diffuseColor.rgb *= 1.0 - ${INNER_LIGHT.soak.toFixed(3)} * innerMask;`,
].join('\n');
