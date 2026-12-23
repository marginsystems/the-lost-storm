import type { IUniform, Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { MeshStandardMaterial, Vector2 } from 'three';
import { glsl } from './glsl.ts';

export const SHORE_WIND = {
  heading: { x: 0.86, z: -0.51 },
  gust: 0.29,
  gustRate: 1.45,
  bow: 0.21,
  bowDepth: 1.7,
  second: 0.71,
  secondAcross: 0.37,
  secondRate: 2.3,
  still: 0.1,
  sway: 0.3,
  flutter: 0.035,
  flutterRate: 7.1,
} as const;

export const SHORE_GUST_TIME: IUniform<number> = { value: 0 };

export const WIND_GLSL: string = `
uniform float uWindTime;
vec2 windLean( vec2 at, float phase ) {
  vec2 heading = vec2( ${glsl(SHORE_WIND.heading.x)}, ${glsl(SHORE_WIND.heading.z)} );
  float along = dot( at, heading );
  float across = dot( at, vec2( - heading.y, heading.x ) );
  float gust = 0.5 + 0.5 * sin( along * ${glsl(SHORE_WIND.gust)} - uWindTime * ${glsl(SHORE_WIND.gustRate)} + sin( across * ${glsl(SHORE_WIND.bow)} ) * ${glsl(SHORE_WIND.bowDepth)} );
  gust *= 0.6 + 0.4 * sin( along * ${glsl(SHORE_WIND.second)} + across * ${glsl(SHORE_WIND.secondAcross)} - uWindTime * ${glsl(SHORE_WIND.secondRate)} );
  return heading * ( ${glsl(SHORE_WIND.still)} + gust * ${glsl(SHORE_WIND.sway)} ) + vec2( - heading.y, heading.x ) * sin( uWindTime * ${glsl(SHORE_WIND.flutterRate)} + phase ) * ${glsl(SHORE_WIND.flutter)};
}
`;

const SWAY: string = `#include <begin_vertex>
float swayHigh = clamp( ( instanceMatrix * vec4( transformed, 1.0 ) ).y / uSway.y, 0.0, 1.0 );
vec2 swayBy = windLean( instanceMatrix[ 3 ].xz, swayHigh * 2.0 ) * swayHigh * swayHigh * uSway.x;
transformed += ( transpose( mat3( instanceMatrix ) ) * vec3( swayBy.x, 0.0, swayBy.y ) ) / dot( instanceMatrix[ 0 ].xyz, instanceMatrix[ 0 ].xyz );
`;

export function patchSway(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader'>): void {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nuniform vec2 uSway;\n${WIND_GLSL}`).replace('#include <begin_vertex>', SWAY);
}

export function swayed(material: Material, reach: number, height: number): Material {
  if (reach === 0 || !(material instanceof MeshStandardMaterial)) return material;
  const before: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const bend: IUniform<Vector2> = { value: new Vector2(reach, height) };
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    before(shader, renderer);
    Object.assign(shader.uniforms, { uWindTime: SHORE_GUST_TIME, uSway: bend });
    patchSway(shader);
  };
  material.customProgramCacheKey = (): string => `${key}|sway`;
  return material;
}
