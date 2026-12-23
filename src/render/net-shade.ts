import type { MeshStandardMaterial } from 'three';

export const NET_SHADE = {
  drawnTo: 0.1,
  lostFrom: 0.36,
  sheer: 0.54,
  greyed: 0.42,
  tone: [0.9, 0.9, 1.08],
  luma: [0.2126, 0.7152, 0.0722],
  anchor: '#include <map_fragment>',
} as const;

function glsl(value: number | readonly number[]): string {
  return typeof value === 'number' ? value.toFixed(4) : `vec3(${value.map((part: number): string => part.toFixed(4)).join(', ')})`;
}

const DARKEN: string = [
  NET_SHADE.anchor,
  '#ifdef USE_MAP',
  'vec2 netStep = fwidth(vMapUv);',
  `float netLost = smoothstep(${glsl(NET_SHADE.drawnTo)}, ${glsl(NET_SHADE.lostFrom)}, max(netStep.x, netStep.y));`,
  `vec3 netGrey = dot(diffuseColor.rgb, ${glsl(NET_SHADE.luma)}) * ${glsl(NET_SHADE.tone)};`,
  `diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, netGrey, ${glsl(NET_SHADE.greyed)}) * ${glsl(NET_SHADE.sheer)}, netLost);`,
  '#endif',
].join('\n');

export function shadeFarNet(entry: MeshStandardMaterial): void {
  const compile: MeshStandardMaterial['onBeforeCompile'] = entry.onBeforeCompile.bind(entry);
  const key: string = entry.customProgramCacheKey();
  entry.onBeforeCompile = (shader, renderer): void => {
    compile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(NET_SHADE.anchor, DARKEN);
  };
  entry.customProgramCacheKey = (): string => `${key}-far-net`;
}
