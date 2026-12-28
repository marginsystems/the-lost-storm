import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { LoadedWearable } from './character-library.ts';

interface Inlay {
  readonly axis: string;
  readonly length: number;
  readonly centre: number;
  readonly seam: number;
}

const FORGE = { relief: 1.8, anisotropy: 16 } as const;

const PAIRS: ReadonlyMap<string, Inlay> = new Map([
  ['iron_vambraces', { axis: 'vec3(p.y - 1.451, p.z + 0.079, abs(p.x))', length: 0.194, centre: 0.565, seam: 0.067 }],
  ['iron_sabatons', { axis: 'vec3(abs(p.x) - 0.092, p.z + 0.058, p.y)', length: 0.414, centre: 0.327, seam: 0.035 }],
  ['iron_greaves', { axis: 'vec3(abs(p.x) - 0.101, p.z + 0.018, p.y)', length: 0.316, centre: 0.704, seam: 0.044 }],
]);

const FORGED: string = `
#include <normal_fragment_maps>
{
  vec3 p = vDialCast * vec3(53.0, 38.0, 41.0);
  vec3 grain = sin(p + 1.7 * sin(p.yzx * 1.31));
  float footprint = length(fwidth(p));
  float relief = 0.68 * grain.x * grain.y + 0.32 * grain.z;
  float detail = 1.0 - smoothstep(0.8, 2.6, footprint);
  float wear = relief * detail;
  float scrape = sin(dot(p, vec3(-1.7, 0.83, 1.04)) + 2.2 * grain.y) * (1.0 - smoothstep(0.4, 1.6, footprint));
  float tarnish = clamp(0.42 + 0.54 * wear + 0.21 * scrape, 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.12, 1.16, 1.19), vec3(0.50, 0.57, 0.64), tarnish);
  roughnessFactor = clamp(roughnessFactor + 0.26 * tarnish - 0.10, 0.32, 0.81);
  metalnessFactor *= 1.0 - 0.22 * tarnish;
  vec3 dx = -dFdx(vViewPosition);
  vec3 dy = -dFdy(vViewPosition);
  vec3 x = cross(dy, normal);
  vec3 y = cross(normal, dx);
  float det = dot(dx, x);
  vec3 slope = dFdx(relief) * x + dFdy(relief) * y;
  normal = normalize(normal - slope * (0.0021 * detail * sign(det) / max(abs(det), 0.000001)));
}`;

export function finishDialCasting(material: MeshStandardMaterial): void {
  const compile = material.onBeforeCompile.bind(material);
  const program: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    compile(shader, renderer);
    const start: string = 'varying vec3 vDialCast;\nvoid main() {';
    shader.vertexShader = shader.vertexShader.replace('void main() {', start + '\nvDialCast = position;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', start).replace('#include <normal_fragment_maps>', FORGED);
  };
  material.customProgramCacheKey = (): string => program + '-dial-casting';
}

const FLUTING: string = `
#include <metalnessmap_fragment>
{
  vec2 direction = vDialPlate.xy / max(0.001, length(vDialPlate.xy));
  float band = vDialPlate.z + 0.077 * abs(direction.x);
  float margins = abs(abs(band) - 0.364);
  float width = max(fwidth(margins), 0.009);
  float border = 1.0 - smoothstep(0.0, width, margins - SEAM);
  float ridge = 1.0 - smoothstep(0.0, width, abs(margins - 2.15 * SEAM) - 0.28 * SEAM);
  float crest = abs(direction.x) + abs(band + 0.033) * 1.9;
  float bevel = abs(crest - 0.39);
  float medallion = 1.0 - smoothstep(0.015, 0.042 + fwidth(bevel), bevel);
  float stripe = clamp(border + 0.77 * ridge + medallion, 0.0, 1.0);
  vec2 doubleAngle = vec2(direction.x * direction.x - direction.y * direction.y, 2.0 * direction.x * direction.y);
  float flute = doubleAngle.x * doubleAngle.x - doubleAngle.y * doubleAngle.y;
  float rib = flute * flute;
  vec3 burnished = vec3(0.097, 0.221, 0.502) * (0.83 + 0.55 * rib);
  vec3 edging = mix(vec3(0.64, 0.81, 0.97), vec3(0.95, 0.524, 0.207), ridge);
  diffuseColor.rgb *= mix(burnished, edging, stripe);
  metalnessFactor = mix(metalnessFactor, 0.74, stripe);
  roughnessFactor = clamp(roughnessFactor + 0.13 - 0.068 * rib - 0.16 * stripe, 0.24, 0.83);
}`;

export function dressDialArmour(steel: MeshStandardMaterial, worn: Pick<LoadedWearable, 'def' | 'frame'>): void {
  if (steel.name !== 'forge_steel' || worn.frame !== 'man' || worn.def.overlay?.frame !== worn.frame) return;
  const cut: Inlay | undefined = PAIRS.get(worn.def.id);
  if (cut === undefined) return;
  const compile = steel.onBeforeCompile.bind(steel);
  const program: string = steel.customProgramCacheKey();
  steel.normalScale.multiplyScalar(FORGE.relief);
  for (const map of [steel.map, steel.normalMap, steel.roughnessMap]) {
    if (map !== null && map.anisotropy < FORGE.anisotropy) {
      map.anisotropy = FORGE.anisotropy;
      map.needsUpdate = true;
    }
  }
  steel.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    compile(shader, renderer);
    const start: string = 'varying vec3 vDialPlate;\nvoid main() {';
    shader.vertexShader = shader.vertexShader.replace('void main() {', `${start}
    {
      vec3 p = position;
      vDialPlate = ${cut.axis};
      vDialPlate.z = (vDialPlate.z - ${cut.centre}) / ${cut.length};
    }`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', start).replace('#include <metalnessmap_fragment>', FLUTING.replaceAll('SEAM', String(cut.seam)));
  };
  steel.customProgramCacheKey = (): string => program + '-dial-' + worn.def.id;
}
