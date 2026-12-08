import type { IUniform, Texture } from 'three';
import { DataTexture, TextureLoader, Vector4 } from 'three';
import { assetUrl } from './asset-url.ts';

export const WAKE_BAKE = {
  zone: 'between',
  path: 'textures/light-bakes/between-wake.webp',
  size: 12,
  pixels: 256,
  edge: 0.12,
  shadow: 0.9,
  bounce: 0.45,
} as const;

const NEUTRAL: Texture = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NEUTRAL.needsUpdate = true;

interface WakeBakeUniforms {
  readonly uWakeLightMap: IUniform<Texture>;
  readonly uWakeLightAt: IUniform<Vector4>;
}

export interface WakeLightBake {
  readonly uniforms: WakeBakeUniforms;
  place(x: number, z: number, amount: number): void;
  prepare(): Promise<void>;
  dispose(): void;
}

export function createWakeLightBake(zone: string): WakeLightBake {
  const uniforms: WakeBakeUniforms = {
    uWakeLightMap: { value: NEUTRAL },
    uWakeLightAt: { value: new Vector4(0, 0, 0, 1 / WAKE_BAKE.size) },
  };
  let pending: Promise<void> | null = null;
  let disposed: boolean = false;
  const load = async (): Promise<void> => {
    try {
      const texture: Texture = await new TextureLoader().loadAsync(assetUrl(WAKE_BAKE.path));
      if (disposed) texture.dispose();
      else {
        texture.flipY = false;
        texture.needsUpdate = true;
        uniforms.uWakeLightMap.value = texture;
      }
    } catch {
      return;
    }
  };
  return {
    uniforms,
    place(x: number, z: number, amount: number): void {
      uniforms.uWakeLightAt.value.set(x, z, zone === WAKE_BAKE.zone ? amount : 0, 1 / WAKE_BAKE.size);
    },
    prepare(): Promise<void> {
      if (disposed || zone !== WAKE_BAKE.zone || typeof document === 'undefined') return Promise.resolve();
      pending ??= load();
      return pending;
    },
    dispose(): void {
      disposed = true;
      if (uniforms.uWakeLightMap.value !== NEUTRAL) uniforms.uWakeLightMap.value.dispose();
      uniforms.uWakeLightMap.value = NEUTRAL;
    },
  };
}

export const WAKE_BAKE_LIGHT: string = `
uniform sampler2D uWakeLightMap;
uniform vec4 uWakeLightAt;
vec3 wakeLight( vec3 ground, vec2 surface ) {
  if ( uWakeLightAt.z <= 0.0 ) return ground;
  vec2 uv = ( surface - uWakeLightAt.xy ) * uWakeLightAt.w + 0.5;
  vec2 edge = min(uv, 1.0 - uv);
  float weight = smoothstep(0.0, ${WAKE_BAKE.edge}, min(edge.x, edge.y)) * uWakeLightAt.z;
  vec4 baked = texture2D( uWakeLightMap, uv );
  baked *= baked;
  return ground * (vec3(mix(1.0, baked.a, weight * ${WAKE_BAKE.shadow})) + baked.rgb * weight * ${WAKE_BAKE.bounce});
}
`;
