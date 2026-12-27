import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
import { MOON_EDGE, MOON_EDGE_HEAD } from './moon-edge.ts';

const HONING = {
  metal: 0.5,
  anisotropy: 16,
  environment: 1.35,
  polished: 0.82,
  minimumRoughness: 0.26,
  spread: 0.14,
  varianceLimit: 0.12,
  metalStart: 0.08,
  metalFull: 0.52,
  edge: 0.46,
  glint: 0.75,
  sweep: 0.65,
  angle: 0.55,
  slope: 0.38,
  width: 0.18,
  centre: 0.43,
  tint: 0.48,
  sky: 0.72,
} as const;

const AXIS: string = 'varying float vWeaponAxis;';
const INLAY: string = 'STORM_WEAPON_INLAY';
const INCANDESCENCE: string = '#include <emissivemap_fragment>';
const PHYSICAL: string = '#include <lights_physical_fragment>';
const LIGHT: string = '#include <lights_fragment_end>';

const SURFACE: string = `
{
  vec3 dx = dFdx(normal);
  vec3 dy = dFdy(normal);
  float spread = min(${HONING.varianceLimit}, ${HONING.spread} * (dot(dx, dx) + dot(dy, dy)));
  float steel = smoothstep(${HONING.metalStart}, ${HONING.metalFull}, metalnessFactor);
  float honed = max(${HONING.minimumRoughness}, roughnessFactor * ${HONING.polished});
  roughnessFactor = mix(roughnessFactor, min(1.0, sqrt(honed * honed + spread)), steel);
}
${PHYSICAL}`;

const REFLECTION: string = `
${LIGHT}
{
  vec3 mirror = reflect(-normalize(vViewPosition), normal);
  float band = mirror.y + mirror.x * ${HONING.slope} + (vWeaponAxis - ${HONING.centre}) * ${HONING.sweep};
  float width = ${HONING.width} + fwidth(band);
  float glint = 1.0 - smoothstep(0.0, width, abs(band));
  float steel = smoothstep(${HONING.metalStart}, ${HONING.metalFull}, metalnessFactor);
  vec3 tint = mix(vec3(1.0), diffuseColor.rgb, ${HONING.tint});
  vec3 sky = uMoonEdge * ${HONING.sky} + reflectedLight.indirectDiffuse;
  reflectedLight.indirectSpecular += sky * tint * steel * (${HONING.edge} * shadeFacing + ${HONING.glint} * glint * glint);
}`;

export function finishWeapon(material: MeshStandardMaterial): boolean {
  for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.emissiveMap]) {
    if (map !== null && map.anisotropy < HONING.anisotropy) {
      map.anisotropy = HONING.anisotropy;
      map.needsUpdate = true;
    }
  }
  if (material.metalness < HONING.metal) return false;
  if (material.userData['weaponInlay'] === true) material.defines = { ...material.defines, [INLAY]: '' };
  material.envMapIntensity *= HONING.environment;
  return true;
}

export function weaponReflection(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>): void {
  shader.uniforms['uMoonEdge'] = MOON_EDGE;
  shader.vertexShader = shader.vertexShader.replace('void main() {', `${AXIS}
#ifdef ${INLAY}
attribute float inlayHeat;
varying float vInlayHeat;
#endif
void main() {
  #ifdef ${INLAY}
  vInlayHeat = inlayHeat;
  #endif
  vWeaponAxis = position.y + position.x * ${HONING.angle};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${AXIS}
#ifdef ${INLAY}
varying float vInlayHeat;
#endif
${MOON_EDGE_HEAD}
void main() {`)
    .replace(INCANDESCENCE, `${INCANDESCENCE}
#ifdef ${INLAY}
  totalEmissiveRadiance += vColor.rgb * vInlayHeat;
#endif
`)
    .replace(PHYSICAL, SURFACE)
    .replace(LIGHT, REFLECTION);
}
