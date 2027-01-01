import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

export const NO_METAL = {
  read: 'uniform float metalness;',
  fixed: 'const float metalness = 0.0;',
  key: 'no-metal',
} as const;

const settled: WeakSet<MeshStandardMaterial> = new WeakSet<MeshStandardMaterial>();

export function hasNoMetal({ metalness, metalnessMap }: Pick<MeshStandardMaterial, 'metalness' | 'metalnessMap'>): boolean {
  return metalness === 0 && metalnessMap === null;
}

export function withoutMetal(material: MeshStandardMaterial): MeshStandardMaterial {
  if (settled.has(material) || !hasNoMetal(material)) return material;
  settled.add(material);
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = `${material.customProgramCacheKey()}|${NO_METAL.key}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(NO_METAL.read, NO_METAL.fixed);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}
