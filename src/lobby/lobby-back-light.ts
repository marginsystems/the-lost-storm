import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { ShaderChunk } from 'three';
import { FACE_LIGHT } from '../render/face-light.ts';
import { glsl } from '../render/glsl.ts';

export const LOBBY_BACK_LIGHT = {
  slot: 1,
  share: 0.3,
  cacheKey: 'soft-back-light',
  include: '#include <lights_fragment_begin>',
} as const;

const SOFTENED: string = [FACE_LIGHT.read, `#if UNROLLED_LOOP_INDEX == ${LOBBY_BACK_LIGHT.slot}`, `directLight.color *= ${glsl(LOBBY_BACK_LIGHT.share)};`, '#endif'].join('\n');

export function softBackLight(fragmentShader: string, chunk: string = ShaderChunk.lights_fragment_begin): string {
  const lit: string = fragmentShader.replace(LOBBY_BACK_LIGHT.include, chunk);
  if (!lit.includes(FACE_LIGHT.read)) throw new Error('The piece shader reads no directional light to soften');
  return lit.replace(FACE_LIGHT.read, SOFTENED);
}

export function withSoftBackLight(material: MeshStandardMaterial): MeshStandardMaterial {
  const before: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = `${material.customProgramCacheKey()}:${LOBBY_BACK_LIGHT.cacheKey}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    before(shader, renderer);
    shader.fragmentShader = softBackLight(shader.fragmentShader);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}
