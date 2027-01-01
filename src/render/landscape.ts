import { Color, Vector2, Vector4 } from 'three';
import type { IUniform } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { glsl } from './glsl.ts';
import { COURSE_UNIFORMS, SHAFT_UNIFORMS, showCauseway } from './causeway.ts';
import { COURSE_FINISH, COURSE_HEAD, SHAFT_HEAD, SHAFT_LIGHT, SHAFT_SIGHT } from './causeway-shader.ts';

import profiles from '../../data/landscapes.json' with { type: 'json' };
import { readLandscapes, type Landscape, type Finish } from '../../sim/content/landscapes.ts';

const LANDSCAPES: ReadonlyMap<string, Landscape> = readLandscapes(profiles);

const FINISH: Record<Finish, number> = { moss: 1, rime: 2, ash: 3, gilt: 4, salt: 5 };
const LIGHT = { degrees: Math.PI / 180, fallbackAngle: 32, fallbackSpan: 10, mobile: 0.68, desktop: 1 } as const;

interface LandscapeUniforms {
  readonly uWeathering: IUniform<Color>;
  readonly uShaft: IUniform<Color>;
  readonly uLandscape: IUniform<Vector4>;
  readonly uRelief: IUniform<number>;
  readonly uLandFloor: IUniform<Vector2>;
}

const uniforms: LandscapeUniforms = {
  uWeathering: { value: new Color() },
  uShaft: SHAFT_UNIFORMS.uShaft,
  uLandscape: { value: new Vector4() },
  uRelief: SHAFT_UNIFORMS.uRelief,
  uLandFloor: { value: new Vector2(1, 0) },
};

export function landscapePalette(zone: ZoneDef): Landscape {
  return LANDSCAPES.get(zone.id) ?? { id: zone.id, finish: 'salt', deposit: zone.ambience.skyColor, shaft: zone.ambience.keyColor, angle: LIGHT.fallbackAngle, span: LIGHT.fallbackSpan, cover: 1, gather: 0 };
}

let requested = 0;
let committed = 0;

export function requestLandscape(zone: ZoneDef, mobile: boolean): () => () => void {
  requested += 1;
  const request: number = requested;
  return (): (() => void) => {
    if (request <= committed) return (): void => {};
    activateLandscape(zone, mobile);
    committed = request;
    return (): void => {
      if (committed !== request) return;
      uniforms.uRelief.value = 0;
      showCauseway(undefined);
    };
  };
}

function activateLandscape(zone: ZoneDef, mobile: boolean): void {
  const { finish, deposit, shaft, angle, span, cover, gather } = landscapePalette(zone);
  showCauseway(zone);
  const radians: number = angle * LIGHT.degrees;
  uniforms.uWeathering.value.set(deposit);
  uniforms.uShaft.value.set(shaft);
  uniforms.uLandscape.value.set(Math.cos(radians), Math.sin(radians), 1 / span, FINISH[finish]);
  uniforms.uLandFloor.value.set(cover, gather);
  uniforms.uRelief.value = mobile ? LIGHT.mobile : LIGHT.desktop;
}

interface GrainTuning {
  readonly flatFrom: number;
  readonly flatTo: number;
  readonly along: number;
  readonly up: number;
  readonly scale: number;
}

export const GRAIN: GrainTuning = { flatFrom: 0.2, flatTo: 0.85, along: 1.9, up: 0.63, scale: 4.2 };

const HEAD: string = `
uniform vec3 uWeathering;
uniform vec4 uLandscape;
uniform vec2 uLandFloor;
`;

const SURFACE: string = `
vec3 landNormal = inverseTransformDirection(normal, viewMatrix);
vec2 landAxis = uLandscape.xy;
vec2 landAcross = vec2(-landAxis.y, landAxis.x);
vec2 landPlane = landPoint.xz + landPoint.y * vec2(0.47, 0.73);
vec2 landUv = vec2(dot(landPlane, landAxis), dot(landPlane, landAcross));
float landUp = smoothstep(0.12, 0.94, landNormal.y);
float landFace = max(0., dot(landNormal, vec3(landAxis.x, 0.68, landAxis.y) * 0.825));
float landBreak = landNoise(landUv * 0.51);
float landFlat = smoothstep(${glsl(GRAIN.flatFrom)}, ${glsl(GRAIN.flatTo)}, inverseTransformDirection(nonPerturbedNormal, viewMatrix).y);
float landGrain = landBreak;
if (uRelief >= 1.) {
  float landWallGrain = landFlat < 1. ? landNoise(vec2(landUv.x * ${glsl(GRAIN.along)}, landPoint.y * ${glsl(GRAIN.up)}) * ${glsl(GRAIN.scale)} + landBreak) : 0.;
  float landFlatGrain = landFlat > 0. ? landNoise(landPlane * ${glsl(GRAIN.scale)} + landBreak) : 0.;
  landGrain = mix(landWallGrain, landFlatGrain, landFlat);
}
float landDetail = 1. - smoothstep(0.1, 0.34, length(fwidth(landPlane)));
float landCut = mix(landBreak, landGrain, 0.42 * landDetail);
float landProfile = uLandscape.w;
float landMask = smoothstep(0.42, 0.8, landCut);
float landPolish = 0.;
float landLeaf = smoothstep(0.012, 0.085, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.91);
float landCrown = landLeaf * smoothstep(0.45, 2.6, landAbove);
float landBase = 1. - smoothstep(0.15, 1.55, landAbove);
if (landProfile < 1.5) {
  landMask *= 0.18 + 0.62 * landBase + 0.38 * landUp;
  landPolish = -0.16;
} else if (landProfile < 2.5) {
  landMask = landUp * smoothstep(0.28, 0.83, landCut);
  landPolish = 0.24;
} else if (landProfile < 3.5) {
  float strata = abs(fract(landPoint.y * 1.6 + landUv.y * 0.57 + landCut * 1.7) - 0.5);
  landMask = 0.28 * landMask + (1. - smoothstep(0.012, 0.09, strata)) * landDetail * landBreak;
  landPolish = 0.15;
} else if (landProfile < 4.5) {
  landMask *= 0.3 + 0.7 * landFace;
  landPolish = 0.21;
} else {
  landMask *= 0.27 + 0.73 * max(landBase, landUp);
  landPolish = 0.12;
}
float landCoat = clamp(landMask * landCover * uRelief * (1. - landCrown), 0., 1.);
float landValue = dot(diffuseColor.rgb, vec3(0.25, 0.6, 0.15));
diffuseColor.rgb = mix(diffuseColor.rgb, uWeathering * (landValue * 1.7 + 0.035), landCoat * 0.69);
diffuseColor.rgb *= 1. + uRelief * (landCut - 0.5) * 0.34;
roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor - landPolish, 0.08, 1.), landCoat);
vec2 landSky = landPoint.xz - landAxis * landPoint.y * 0.76;
vec2 landBeam = vec2(dot(landSky, landAcross), dot(landSky, landAxis)) * uLandscape.z;
float landPool = landNoise(landBeam * vec2(2.8, 0.95));
float landBeamCut = landProfile == 4. ? smoothstep(0.09, 0.19, abs(fract(landBeam.x * 2.) - 0.5)) : 1.;
float landLight = smoothstep(0.32 + landGather, 0.82 + 0.4 * landGather, landPool + 0.17 * (landBreak - 0.5)) * landBeamCut;
if (uRelief >= 1.) {
  vec2 reliefGrad = vec2(dFdx(landGrain), dFdy(landGrain));
  vec2 reliefSpan = max(vec2(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), vec2(0.001));
  vec3 ridge = vec3(clamp(reliefGrad / reliefSpan, -4., 4.), 0.);
  normal = normalize(normal - (ridge - normal * dot(normal, ridge)) * landDetail * (0.021 + 0.016 * landCoat));
}
float landRim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
landRim *= smoothstep(0.003, 0.05, landValue);
`;

const GLOW: string = `
float landBounce = landLight * (0.32 + 0.86 * landFace + landCrown * 0.68);
float landLift = 1. + uRelief * (landLight - 0.45) * 0.5;
reflectedLight.directDiffuse += uRelief * uShaft * ((diffuseColor.rgb + vec3(0.022)) * landBounce * 0.49
  + landRim * (0.014 + landFace * 0.049) * (0.6 + landLight)
  + landCoat * landFace * 0.036);
`;

const LIFT: string = `
reflectedLight.indirectDiffuse *= landLift;
`;

interface LandscapeShader {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

export function patchLandscape(shader: LandscapeShader, prop: boolean): void {
  const anchor: string = '#include <lights_physical_fragment>';
  if (!shader.fragmentShader.includes(anchor)) return;
  Object.assign(shader.uniforms, uniforms, SHAFT_UNIFORMS);
  if (!prop) Object.assign(shader.uniforms, COURSE_UNIFORMS);
  const point: string = prop ? 'vPropWorld' : 'cameraPosition - vViewPosition * mat3(viewMatrix)';
  const height: string = prop ? 'propAbove' : '0.';
  const body: string = SURFACE.replaceAll('landNoise', prop ? 'propNoise' : 'groundNoise') + (prop ? '' : COURSE_FINISH) + SHAFT_SIGHT;
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', HEAD + SHAFT_HEAD + (prop ? '' : COURSE_HEAD) + '\nvoid main() {')
    .replace(anchor, `vec3 landPoint = ${point};\nfloat landAbove = ${height};\nfloat landCover = ${prop ? '1.' : 'uLandFloor.x'};\nfloat landGather = 0.32 * uLandFloor.y;\n${body}\n${anchor}\n${GLOW}`)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LIFT + SHAFT_LIGHT);
}
