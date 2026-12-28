import bakes from '../../data/light-bakes.json' with { type: 'json' };
import type { IUniform, MeshStandardMaterial, Texture, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, TextureLoader, Vector4 } from 'three';
import { ZONE_BAKE, zoneBakePath } from './zone-bake-scene.ts';
import { zoneDirectionPath } from './zone-light-direction.ts';
import type { LightBakeEntry, LightBakes } from './zone-light-bakes.ts';
import { readLightBakes } from './zone-light-bakes.ts';
import { assetUrl } from './asset-url.ts';
import { SHAFT_UNIFORMS } from './causeway.ts';
import { MOVING_SHAFT_LIGHT, SHAFT_HEAD, shadowShafts } from './causeway-shader.ts';
import { SKILL_LIGHT_FRAGMENT_BODY, SKILL_LIGHT_FRAGMENT_HEAD, SKILL_LIGHT_SHADE, SKILL_LIGHT_UNIFORMS } from './skill-lights.ts';

export const ZONE_LIGHT = {
  programKey: 'zone-light-bake-v1',
  arrivalSeconds: 0.5,
  occlusion: 0.85,
  directOcclusion: 0.35,
  poolGain: 0.45,
  edgeTexels: 3,
  poolCeiling: 0.98,
  leanFloor: 0.3,
  leanCeiling: 2,
  vertexAnchor: '#include <fog_vertex>',
  fragmentAnchor: 'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
} as const;

export const ZONE_LIGHT_BAKES: LightBakes = readLightBakes(bakes);

interface ZoneLightUniforms {
  readonly uZoneLightMap: IUniform<Texture>;
  readonly uZoneLightArea: IUniform<Vector4>;
  readonly uZoneLightGains: IUniform<Vector4>;
  readonly uZoneLightOn: IUniform<number>;
  readonly uZoneLightAimMap: IUniform<Texture>;
  readonly uZoneLightAimOn: IUniform<number>;
}

function neutralMap(): DataTexture {
  const texture: DataTexture = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

const NEUTRAL: DataTexture = neutralMap();
const LEVEL: DataTexture = neutralMap();

export const ZONE_LIGHT_UNIFORMS: ZoneLightUniforms = {
  uZoneLightMap: { value: NEUTRAL },
  uZoneLightArea: { value: new Vector4(0, 0, 1, 1) },
  uZoneLightGains: { value: new Vector4(ZONE_LIGHT.occlusion, ZONE_LIGHT.directOcclusion, ZONE_LIGHT.poolGain, ZONE_BAKE.poolKnee) },
  uZoneLightOn: { value: 0 },
  uZoneLightAimMap: { value: LEVEL },
  uZoneLightAimOn: { value: 0 },
};

const VERTEX_HEAD: string = 'varying vec3 vZoneLightWorld;';

const VERTEX_BODY: string = [
  'vec4 zoneLightPoint = vec4( transformed, 1.0 );',
  '#ifdef USE_BATCHING',
  '  zoneLightPoint = batchingMatrix * zoneLightPoint;',
  '#endif',
  '#ifdef USE_INSTANCING',
  '  zoneLightPoint = instanceMatrix * zoneLightPoint;',
  '#endif',
  'vZoneLightWorld = ( modelMatrix * zoneLightPoint ).xyz;',
].join('\n');

const FRAGMENT_HEAD: string = [
  'varying vec3 vZoneLightWorld;',
  'uniform sampler2D uZoneLightMap;',
  'uniform vec4 uZoneLightArea;',
  'uniform vec4 uZoneLightGains;',
  'uniform float uZoneLightOn;',
  'uniform sampler2D uZoneLightAimMap;',
  'uniform float uZoneLightAimOn;',
].join('\n');

const FRAGMENT_BODY: string = [
  `float ${SKILL_LIGHT_SHADE} = 1.0;`,
  'if ( uZoneLightOn > 0.0 ) {',
  '  vec2 zoneLightUv = ( vZoneLightWorld.xz - uZoneLightArea.xy ) * uZoneLightArea.zw;',
  '  vec2 zoneLightEdge = min( zoneLightUv, 1.0 - zoneLightUv ) / ( uZoneLightArea.zw * float( ' + ZONE_LIGHT.edgeTexels.toFixed(1) + ' ) * ' + ZONE_BAKE.texel.toFixed(2) + ' );',
  '  float zoneLightWeight = clamp( min( zoneLightEdge.x, zoneLightEdge.y ), 0.0, 1.0 ) * uZoneLightOn;',
  '  if ( zoneLightWeight > 0.0 ) {',
  '    vec4 zoneLightTap = texture2D( uZoneLightMap, zoneLightUv );',
  '    float zoneLightShade = mix( 1.0, zoneLightTap.a * zoneLightTap.a, zoneLightWeight * uZoneLightGains.x );',
  `    ${SKILL_LIGHT_SHADE} = zoneLightShade;`,
  '    reflectedLight.indirectDiffuse *= zoneLightShade;',
  '    reflectedLight.indirectSpecular *= zoneLightShade;',
  '    reflectedLight.directDiffuse *= mix( 1.0, zoneLightShade, uZoneLightGains.y );',
  '    vec3 zoneLightCode = min( zoneLightTap.rgb * zoneLightTap.rgb, vec3( ' + ZONE_LIGHT.poolCeiling.toFixed(2) + ' ) );',
  '    vec3 zoneLightPool = uZoneLightGains.w * zoneLightCode / ( 1.0 - zoneLightCode );',
  '    if ( uZoneLightAimOn > 0.0 ) {',
  '      vec4 zoneLightAim = texture2D( uZoneLightAimMap, zoneLightUv );',
  '      vec3 zoneLightTo = normalize( zoneLightAim.xyz * 2.0 - 1.0 );',
  '      vec3 zoneLightFacing = inverseTransformDirection( normal, viewMatrix );',
  '      float zoneLightLean = clamp( dot( zoneLightFacing, zoneLightTo ) / max( zoneLightTo.y, ' + ZONE_LIGHT.leanFloor.toFixed(2) + ' ), 0.0, ' + ZONE_LIGHT.leanCeiling.toFixed(1) + ' );',
  '      zoneLightPool *= mix( 1.0, zoneLightLean, zoneLightAim.a * uZoneLightAimOn * zoneLightWeight );',
  '    }',
  '    reflectedLight.directDiffuse += zoneLightPool * material.diffuseContribution * ( RECIPROCAL_PI * uZoneLightGains.z * zoneLightWeight );',
  '  }',
  '}',
].join('\n');

export function patchZoneLightShader(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>): void {
  Object.assign(shader.uniforms, ZONE_LIGHT_UNIFORMS, SKILL_LIGHT_UNIFORMS);
  const landscape: boolean = shader.uniforms['uShaftCount'] === SHAFT_UNIFORMS.uShaftCount;
  if (!landscape) Object.assign(shader.uniforms, SHAFT_UNIFORMS);
  shader.vertexShader = shader.vertexShader.replace('void main() {', `${VERTEX_HEAD}\nvoid main() {`).replace(ZONE_LIGHT.vertexAnchor, `${ZONE_LIGHT.vertexAnchor}\n${VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${FRAGMENT_HEAD}\n${landscape ? '' : SHAFT_HEAD}\n${SKILL_LIGHT_FRAGMENT_HEAD}\nvoid main() {`)
    .replace(ZONE_LIGHT.fragmentAnchor, `${FRAGMENT_BODY}\n${landscape ? '' : MOVING_SHAFT_LIGHT}\n${SKILL_LIGHT_FRAGMENT_BODY}\n${ZONE_LIGHT.fragmentAnchor}`);
  shader.fragmentShader = shadowShafts(shader.fragmentShader);
}

const patched: WeakSet<MeshStandardMaterial> = new WeakSet<MeshStandardMaterial>();

export function patchZoneLightMaterial(material: MeshStandardMaterial): MeshStandardMaterial {
  if (patched.has(material)) return material;
  patched.add(material);
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const baseKey: string = material.customProgramCacheKey();
  const key: string = baseKey === '' ? ZONE_LIGHT.programKey : `${baseKey}|${ZONE_LIGHT.programKey}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    patchZoneLightShader(shader);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}

export function zoneLightStrength(secondsSinceReady: number): number {
  const t: number = Math.min(1, Math.max(0, secondsSinceReady / ZONE_LIGHT.arrivalSeconds));
  return t * t * (3 - 2 * t);
}

export function withZoneLightSuspended<T>(work: () => T): T {
  const saved: number = ZONE_LIGHT_UNIFORMS.uZoneLightOn.value;
  const savedSkills: number = SKILL_LIGHT_UNIFORMS.uSkillLightCount.value;
  const savedShafts: number = SHAFT_UNIFORMS.uShaftCount.value;
  ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = 0;
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = 0;
  SHAFT_UNIFORMS.uShaftCount.value = 0;
  try {
    return work();
  } finally {
    ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = saved;
    SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = savedSkills;
    SHAFT_UNIFORMS.uShaftCount.value = savedShafts;
  }
}

export interface ZoneLightBake {
  readonly ready: Promise<boolean>;
  update(time: number): void;
  dispose(): void;
}

export interface ZoneLightLoader {
  load(path: string): Promise<Texture>;
}

const TEXTURES: ZoneLightLoader = {
  load: (path: string): Promise<Texture> => new TextureLoader().loadAsync(assetUrl(path)),
};

let owner: symbol | null = null;

function release(): void {
  const held: Texture = ZONE_LIGHT_UNIFORMS.uZoneLightMap.value;
  const aimed: Texture = ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value;
  ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = 0;
  ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value = 0;
  ZONE_LIGHT_UNIFORMS.uZoneLightMap.value = NEUTRAL;
  ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value = LEVEL;
  if (held !== NEUTRAL) held.dispose();
  if (aimed !== LEVEL) aimed.dispose();
}

function readyTexture(texture: Texture): Texture {
  texture.flipY = false;
  texture.colorSpace = NoColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createZoneLightBake(zone: string, loader: ZoneLightLoader = TEXTURES, bakesIn: LightBakes = ZONE_LIGHT_BAKES): ZoneLightBake {
  const mine: symbol = Symbol(`zone-light:${zone}`);
  owner = mine;
  release();
  const entry: LightBakeEntry | undefined = bakesIn.zones[zone];
  if (entry === undefined) {
    return {
      ready: Promise.resolve(false),
      update(): void {},
      dispose(): void {
        if (owner === mine) owner = null;
      },
    };
  }
  let disposed: boolean = false;
  let readyAt: number | null = null;
  let arrived: boolean = false;
  let aimed: boolean = false;
  const ready: Promise<boolean> = loader
    .load(zoneBakePath(zone))
    .then((texture: Texture): boolean => {
      if (disposed || owner !== mine) {
        texture.dispose();
        return false;
      }
      ZONE_LIGHT_UNIFORMS.uZoneLightMap.value = readyTexture(texture);
      ZONE_LIGHT_UNIFORMS.uZoneLightArea.value.set(entry.x, entry.z, 1 / entry.width, 1 / entry.depth);
      arrived = true;
      return true;
    })
    .catch((): boolean => false);
  if (entry.directions === true) {
    loader
      .load(zoneDirectionPath(zone))
      .then((texture: Texture): boolean => {
        if (disposed || owner !== mine) {
          texture.dispose();
          return false;
        }
        ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value = readyTexture(texture);
        aimed = true;
        return true;
      })
      .catch((): boolean => false);
  }
  return {
    ready,
    update(time: number): void {
      if (disposed || owner !== mine || !arrived) return;
      readyAt ??= time;
      ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = zoneLightStrength(time - readyAt);
      ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value = aimed ? 1 : 0;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (owner !== mine) return;
      owner = null;
      release();
    },
  };
}
