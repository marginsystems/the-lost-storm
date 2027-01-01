import type { WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { DoubleSide, MeshStandardMaterial } from 'three';
import { ARMOUR_LINE, CRAFT } from './armour-finish.ts';
import { ASH } from './enemy-finish.ts';
import { glsl } from './glsl.ts';

export const CORNER_MATERIAL = {
  name: 'storm_corners',
  programKey: 'storm-corners',
  skinFrom: 0.5,
  wornFrom: 0.25,
  eyeFrom: 0.75,
} as const;

export const CORNER_SOURCE: MeshStandardMaterial = new MeshStandardMaterial({ name: CORNER_MATERIAL.name, side: DoubleSide, roughness: 1, metalness: 0 });

const CARRIED: string = 'varying vec4 vTone;\nvarying vec4 vFinish;\nvarying vec4 vEdging;\nvarying float vSeam;';

const BARE: string = `vFinish.a > ${glsl(CORNER_MATERIAL.skinFrom)}`;

const WORN: string = `vTone.a > ${glsl(CORNER_MATERIAL.wornFrom)} && vTone.a < ${glsl(CORNER_MATERIAL.eyeFrom)}`;

const PALE: string = `#define ${ASH.share} ( ${BARE} ? ${glsl(ASH.skin)} : ${ASH.material} )`;

const VERTEX: string = `attribute vec4 tone;
attribute vec4 finish;
attribute vec4 edging;
attribute float seam;
${CARRIED}
void main() {
vTone = tone;
vFinish = finish;
vEdging = edging;
vSeam = seam;`;

const COLOUR: string = '#include <color_fragment>\ndiffuseColor.rgb *= vTone.rgb * vTone.rgb;';

const FRONT_SKIN: string = `if ( ${BARE} && ! gl_FrontFacing ) diffuseColor.a = 0.0;`;

const FINISH: string = `#include <metalnessmap_fragment>
{
  float edge = abs( vSeam );
  float inlay = vFinish.z * armourLine( edge, ${glsl(CRAFT.rim)} );
  float inset = vFinish.z * armourLine( edge, ${glsl(CRAFT.inset)} );
  vec3 trim = vEdging.rgb * vEdging.rgb * ( ${glsl(CRAFT.trimShade)} + ${glsl(CRAFT.glint)} * armourLine( edge, ${glsl(CRAFT.glintWidth)} ) );
  diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - inset * ${glsl(CRAFT.shadow / CRAFT.brightness)} ), trim, inlay * ${glsl(CRAFT.commonMetal)} );
  metalnessFactor = mix( vFinish.y, ${glsl(CRAFT.metalness)}, inlay );
  roughnessFactor = mix( vFinish.x, ${glsl(CRAFT.roughness)}, inlay );
}`;

const UNMARKED: string = `vec3 wornPaint = diffuseColor.rgb;
vec3 wornGlow = totalEmissiveRadiance;
vec3 wornFace = normal;
vec2 wornFinish = vec2( roughnessFactor, metalnessFactor );
#include <normal_fragment_maps>`;

const WORN_AGAIN: string = `if ( ${WORN} ) {
  diffuseColor.rgb = wornPaint;
  totalEmissiveRadiance = wornGlow;
  normal = wornFace;
  roughnessFactor = wornFinish.x;
  metalnessFactor = wornFinish.y;
}
#include <clearcoat_normal_fragment_begin>`;

const SHELTER: string = '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vEdging.a;';

export type CornerShader = Pick<WebGLProgramParametersWithUniforms, 'fragmentShader' | 'vertexShader'>;

export function patchCornerShader(shader: CornerShader, frontSkin: boolean): void {
  shader.vertexShader = shader.vertexShader.replace('void main() {', VERTEX);
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform float uGhostEye;', `#define uGhostEye step( ${glsl(CORNER_MATERIAL.eyeFrom)}, vTone.a )`)
    .replace('void main() {', `${CARRIED}\n${PALE}\n${ARMOUR_LINE}\nvoid main() {`)
    .replace('#include <color_fragment>', frontSkin ? `${COLOUR}\n${FRONT_SKIN}` : COLOUR)
    .replace('#include <metalnessmap_fragment>', FINISH)
    .replace('#include <normal_fragment_maps>', UNMARKED)
    .replace('#include <clearcoat_normal_fragment_begin>', WORN_AGAIN)
    .replace('#include <aomap_fragment>', SHELTER);
}

export function wearCorners(material: MeshStandardMaterial, frontSkin: boolean): void {
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = `${material.customProgramCacheKey()}-${CORNER_MATERIAL.programKey}${frontSkin ? '-front' : ''}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    patchCornerShader(shader, frontSkin);
  };
  material.customProgramCacheKey = (): string => key;
}
