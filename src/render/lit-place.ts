import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { BOUNCE_FRAGMENT_BODY, BOUNCE_VERTEX_BODY, BOUNCE_VERTEX_DECLARATION } from '../three-kit/bounce-light/shader.ts';

type ShaderText = Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>;

function along(axis: number): string {
  return `dot( vViewPosition.zyx, mat3( viewMatrix )[ ${axis} ].zyx )`;
}

export const LIT_PLACE: string = `cameraPosition - vec3( ${along(0)}, ${along(1)}, ${along(2)} )`;

const PLACED: string = `vec3 vBounceWorld = ${LIT_PLACE};`;

export function placeBounce(shader: ShaderText): void {
  if (shader.fragmentShader.includes(PLACED)) return;
  if (!shader.fragmentShader.includes(BOUNCE_VERTEX_DECLARATION) || !shader.fragmentShader.includes(BOUNCE_FRAGMENT_BODY)) throw new Error('The shader has no bounce light to find the place for');
  shader.vertexShader = shader.vertexShader.replace(BOUNCE_VERTEX_DECLARATION, '').replace(BOUNCE_VERTEX_BODY, '');
  shader.fragmentShader = shader.fragmentShader.replace(BOUNCE_VERTEX_DECLARATION, '').replace(BOUNCE_FRAGMENT_BODY, `${PLACED}\n${BOUNCE_FRAGMENT_BODY}`);
}

const placed: WeakSet<MeshStandardMaterial> = new WeakSet<MeshStandardMaterial>();

export function withBouncePlaced(material: MeshStandardMaterial): MeshStandardMaterial {
  if (placed.has(material)) return material;
  placed.add(material);
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    placeBounce(shader);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}
