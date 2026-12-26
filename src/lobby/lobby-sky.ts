import type { Camera, Texture } from 'three';
import { Matrix4, RepeatWrapping, ShaderMaterial } from 'three';
import { STORM_SKY } from '../title-gate/panorama.ts';

export const LOBBY_SKY = { light: 0.32, anisotropy: 16 } as const;

export interface LobbySky {
  readonly material: ShaderMaterial;
  prepare(): Promise<void>;
  release(): void;
}

export type SkyLoader = (url: string) => Promise<Texture | null>;

const BACKDROP_VERTEX: string = `
uniform mat4 uViewToWorld;
uniform mat4 uClipToView;
varying vec2 vUv;
varying vec3 vRay;
void main() {
  vUv = uv;
  vec3 ray = (uClipToView * vec4(position.xy, 1.0, 1.0)).xyz;
  vRay = mat3(uViewToWorld) * ray;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BACKDROP_FRAGMENT: string = `
uniform sampler2D tMap;
uniform sampler2D tSky;
varying vec2 vUv;
varying vec3 vRay;
void main() {
  const float pitch = radians(${STORM_SKY.pitch});
  const float turn = 6.28318530718;
  float forward = -vRay.z * cos(pitch) - vRay.y * sin(pitch);
  float up = -vRay.z * sin(pitch) + vRay.y * cos(pitch);
  vec2 at = vec2(${STORM_SKY.centre} + atan(vRay.x, forward) / turn, 0.5 + 2.0 * atan(up, length(vec2(vRay.x, forward))) / turn);
  vec3 cloud = texture2D(tSky, at).rgb;
  vec3 air = texture2D(tMap, vUv).rgb;
  gl_FragColor = vec4(air + cloud * ${LOBBY_SKY.light.toFixed(3)}, 1.0);
}
`;

export function backdropMaterial(backdrop: Texture, camera?: Camera): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: BACKDROP_FRAGMENT,
    uniforms: {
      tMap: { value: backdrop },
      tSky: { value: null },
      uViewToWorld: { value: camera?.matrixWorld ?? new Matrix4() },
      uClipToView: { value: camera?.projectionMatrixInverse ?? new Matrix4() },
    },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export function createLobbySky(backdrop: Texture, camera: Camera, load?: SkyLoader): LobbySky {
  const material: ShaderMaterial = backdropMaterial(backdrop, camera);
  let pending: Promise<void> | null = null;
  let panorama: Texture | null = null;
  const set = (texture: Texture | null): void => {
    panorama = texture;
    const sky = material.uniforms['tSky'];
    if (sky !== undefined) sky.value = texture;
  };
  return {
    material,
    prepare(): Promise<void> {
      if (load === undefined) return Promise.resolve();
      if (pending !== null) return pending;
      const next: Promise<void> = load(STORM_SKY.url).catch((): null => null).then((texture: Texture | null): void => {
        if (pending !== next) {
          texture?.dispose();
          return undefined;
        }
        if (texture === null) {
          pending = null;
          return undefined;
        }
        texture.wrapS = RepeatWrapping;
        texture.anisotropy = LOBBY_SKY.anisotropy;
        set(texture);
        return undefined;
      });
      pending = next;
      return next;
    },
    release(): void {
      pending = null;
      panorama?.dispose();
      set(null);
    },
  };
}
