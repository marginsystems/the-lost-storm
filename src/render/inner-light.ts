import type { IUniform } from 'three';
import { Color, Vector2, Vector3, Vector4 } from 'three';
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
} as const;

export interface InnerUniforms {
  readonly uInnerPaint: IUniform<Vector3>;
  readonly uInnerCut: IUniform<Vector4>;
  readonly uInnerCore: IUniform<Vector2>;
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
  if (light === undefined) return { uInnerPaint: { value: new Vector3() }, uInnerCut: { value: new Vector4(1, 2, 0, 0) }, uInnerCore: { value: new Vector2(1, 1) }, uInnerColor: { value: new Color(0, 0, 0) }, uInnerClock: INNER_CLOCK };
  return {
    uInnerPaint: { value: new Vector3(...light.paint) },
    uInnerCut: { value: new Vector4(light.from, light.full, light.low, light.high) },
    uInnerCore: { value: new Vector2(light.core, light.coreGain) },
    uInnerColor: { value: new Color(light.color).multiplyScalar(light.strength) },
    uInnerClock: INNER_CLOCK,
  };
}

export const INNER_VERTEX_DECLARE: string = 'uniform float uInnerClock;\nvarying float vInnerBreath;';

export const INNER_VERTEX: string = `vInnerBreath = 1.0 + ${INNER_LIGHT.breath.toFixed(3)} * sin(uInnerClock + modelMatrix[3].x * ${INNER_LIGHT.acrossX.toFixed(3)} + modelMatrix[3].z * ${INNER_LIGHT.acrossZ.toFixed(3)});`;

export const INNER_DECLARE: string = 'uniform vec3 uInnerPaint;\nuniform vec4 uInnerCut;\nuniform vec2 uInnerCore;\nuniform vec3 uInnerColor;\nuniform float uInnerLevel;\nvarying float vInnerBreath;';

export const INNER_SHADE: string = [
  `  vec3 innerSkin = diffuseColor.rgb / max(diffuse, vec3(${INNER_LIGHT.tintFloor.toFixed(3)}));`,
  `  float innerRelief = ${INNER_LIGHT.shadow.toFixed(3)} + ${INNER_LIGHT.relief.toFixed(3)} * max(innerSkin.r, max(innerSkin.g, innerSkin.b));`,
  `  float innerCore = mix(uInnerCore.y, 1.0, smoothstep(uInnerCore.x, uInnerCore.x + ${INNER_LIGHT.edge.toFixed(3)}, abs(vDread.x)));`,
  `  float innerBand = smoothstep(uInnerCut.z - ${INNER_LIGHT.edge.toFixed(3)}, uInnerCut.z, vDread.y) * (1.0 - smoothstep(uInnerCut.w, uInnerCut.w + ${INNER_LIGHT.edge.toFixed(3)}, vDread.y));`,
  '  float innerMask = smoothstep(uInnerCut.x, uInnerCut.y, dot(innerSkin, uInnerPaint)) * innerBand;',
  `  float innerFacet = mix(${INNER_LIGHT.turned.toFixed(3)}, ${INNER_LIGHT.faced.toFixed(3)}, pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${INNER_LIGHT.cut.toFixed(3)}));`,
  '  totalEmissiveRadiance += uInnerColor * (innerMask * innerRelief * innerFacet * innerCore * uInnerLevel * vInnerBreath);',
  `  diffuseColor.rgb *= 1.0 - ${INNER_LIGHT.soak.toFixed(3)} * innerMask;`,
].join('\n');
