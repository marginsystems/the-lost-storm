import { Color, Vector4 } from 'three';
import type { IUniform, MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { BodyGloss, RigCoat } from '../../sim/content/coat-types.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { BodyMaterial, MonsterDef } from '../../sim/content/types.ts';
import { COAT_DECLARE, COAT_SHADE, COAT_VERTEX, COAT_VERTEX_DECLARE, coatUniforms, dulled } from './beast-coat.ts';
import { isBareSkin } from './bare-skin.ts';
import type { BodyLook } from './body-build.ts';
import { GLOSS_DECLARE, GLOSS_SHADE, glossUniforms, type GlossUniforms } from './body-gloss.ts';
import { WOUND_DECLARE, WOUND_SHADE, woundUniforms, type WoundUniforms } from './body-wounds.ts';
import { crestFor } from './boss-crests.ts';
import { INNER_DECLARE, INNER_LIGHT, INNER_SHADE, INNER_VERTEX, INNER_VERTEX_DECLARE, innerUniforms, type InnerUniforms } from './inner-light.ts';
import { CROWN_DECLARE, CROWN_SHADE, crownUniforms, type CrownUniforms } from './split-crown.ts';

export interface BodySkin {
  readonly coat?: RigCoat | undefined;
  readonly gloss?: BodyGloss | undefined;
}

const BARE_SKIN: BodySkin = {};

const PLAIN_LOOK: Pick<BodyLook, 'grain' | 'vein'> = { grain: 1, vein: 1 };

const PALETTE: ReadonlyMap<string, string> = new Map([
  ['unfinished', '#ff763f'], ['still', '#a1e9ff'], ['menders', '#e8596c'], ['stormcallers', '#70bdff'],
  ['timekeepers', '#ffc660'], ['beasts', '#d5b376'], ['wardens', '#9be4ab'], ['risen', '#a4edc2'],
  ['cinders', '#ff4b17'], ['timekeeper_works', '#f99850'],
]);

interface Surface {
  readonly metal: number;
  readonly polish: number;
  readonly scale: number;
  readonly ridge: number;
}

const SURFACES: Record<BodyMaterial, Surface> = {
  flesh: { metal: 0, polish: 0.89, scale: 21, ridge: 0.13 },
  bone: { metal: 0.05, polish: 0.77, scale: 36, ridge: 0.22 },
  hide: { metal: 0, polish: 0.91, scale: 57, ridge: 0.21 },
  chitin: { metal: 0.17, polish: 0.58, scale: 25, ridge: 0.3 },
  armour: { metal: 0.32, polish: 0.62, scale: 13, ridge: 0.18 },
};

const FINISH = {
  bossRim: 0.22, rim: 0.115, bossVein: 0.26, vein: 0.034, bossShade: 0.77, shade: 0.94,
  pallor: 0.91, bone: 0.72, relief: 0.46, ash: [0.94, 1.035, 1.01], mixedSkin: 0.32,
  cinder: '#4d5e69', dye: 0.42, clothRoughness: 0.93,
  crestLight: 1.65, contrast: 1.16, grain: 0.62, crease: 0.062, fade: 0.36,
  breaks: 0.72, pitch: 0.56, slope: 0.43, fold: 0.79, curl: 0.37, taper: 0.17, sheen: 0.19, insideOut: -0.2,
} as const;

export const ASH = { share: 'ASH_SHARE', material: 'uPatina.w', skin: FINISH.pallor } as const;

export function ironDye(tint: string): string {
  return `#${new Color(tint).lerp(new Color(FINISH.cinder), FINISH.dye).getHexString()}`;
}

const marks = (coat: string): string => `
#include <normal_fragment_maps>
if (dot(normal, normalize(vViewPosition)) < ${FINISH.insideOut.toFixed(1)}) normal = -normal;
{
  vec3 p = vDread * uHide.z;
  float split = sin(p.x + p.z + sin(p.y * ${FINISH.pitch}));
  float fold = split + p.y + ${FINISH.slope}*abs(p.x) + ${FINISH.fold}*sin(p.z + sin(p.x*${FINISH.curl}));
  float detail = 1.0-smoothstep(${FINISH.fade},1.0,fwidth(fold));
  float ridge = abs(sin(fold));
  float fissure = (1.0-smoothstep(0.0,${FINISH.crease}+fwidth(fold),ridge))*detail*smoothstep(0.0,${FINISH.breaks},split);
  float grain = split*detail;
  float edge = 1.0-abs(dot(normal,normalize(vViewPosition)));
  edge *= edge;
${INNER_SHADE}
  vec3 paint = max(vec3(0.0), diffuseColor.rgb*${FINISH.contrast} - diffuseColor.rgb*(1.0-diffuseColor.rgb)*${FINISH.taper});
  if (${ASH.share} > 0.0) {
    float ashValue = dot(paint, vec3(0.30, 0.59, 0.11));
    vec3 ashSkin = vec3(${FINISH.ash.join(', ')}) * mix(ashValue, sqrt(max(ashValue, 0.0)), ${FINISH.relief});
    paint = mix(paint, ashSkin, ${ASH.share});
  }
  diffuseColor.rgb = paint * (uPatina.z + uHide.w*detail*(abs(split)-${FINISH.grain})) + uBlood * fissure * uPatina.y;
  roughnessFactor = clamp(roughnessFactor*uHide.y + grain*${FINISH.crease},${FINISH.sheen},1.0);
  metalnessFactor = max(metalnessFactor,uHide.x);
${GLOSS_SHADE}
${CROWN_SHADE}
${coat}${WOUND_SHADE}
  totalEmissiveRadiance += uBlood * ((edge*uPatina.x + fissure*uPatina.y) * smoothstep(0.0,${INNER_LIGHT.asleep.toFixed(3)},uInnerLevel));
}`;

export type EnemyShader = Pick<WebGLProgramParametersWithUniforms, 'fragmentShader' | 'uniforms' | 'vertexShader'>;

const MARKS: string = marks('');
const COATED_MARKS: string = marks(`${COAT_SHADE}\n`);

export function patchEnemyShader(shader: EnemyShader, uniforms: Readonly<Record<string, IUniform>>, coated: boolean = false): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace('void main() {', `varying vec3 vDread;\n${INNER_VERTEX_DECLARE}\n${coated ? COAT_VERTEX_DECLARE : ''}\nvoid main() {\n${coated ? COAT_VERTEX : 'vDread = position;'}\n${INNER_VERTEX}`);
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 vDread;\nuniform vec3 uBlood;\nuniform vec4 uHide;\nuniform vec4 uPatina;\n#ifndef ${ASH.share}\n#define ${ASH.share} ${ASH.material}\n#endif\n${INNER_DECLARE}\n${WOUND_DECLARE}\n${GLOSS_DECLARE}\n${CROWN_DECLARE}\n${coated ? COAT_DECLARE : ''}\nvoid main() {`).replace('#include <normal_fragment_maps>', coated ? COATED_MARKS : MARKS);
}

export function finishEnemy(material: MeshStandardMaterial, enemy: MonsterDef, look: Pick<BodyLook, 'grain' | 'vein'> = PLAIN_LOOK, light?: InnerLight, level: IUniform<number> = { value: INNER_LIGHT.steady }, wounds: IUniform<number> = { value: 0 }, { coat, gloss }: BodySkin = BARE_SKIN): void {
  const crest = crestFor(enemy);
  const surface: Surface = SURFACES[enemy.bodyMaterial];
  const colour = new Color(crest?.fire ?? PALETTE.get(enemy.faction) ?? enemy.color);
  const hide = new Vector4(surface.metal, surface.polish, surface.scale * look.grain, coat === undefined ? surface.ridge : 0);
  const patina = crest === undefined ? new Vector4(FINISH.rim, coat === undefined ? FINISH.vein * look.vein : 0, FINISH.shade, 0) : new Vector4(FINISH.bossRim, FINISH.bossVein, FINISH.bossShade, 0);
  if (coat === undefined) {
    if (isBareSkin(material.name)) patina.w = FINISH.pallor;
    else if (enemy.bodyMaterial === 'bone') patina.w = FINISH.bone;
    else if (gloss !== undefined) patina.w = FINISH.mixedSkin;
  }
  const inner: InnerUniforms & CrownUniforms & GlossUniforms = { ...innerUniforms(light), ...crownUniforms(light), ...glossUniforms(gloss) };
  const wounded: WoundUniforms = woundUniforms(enemy.bodyMaterial, look);
  if (coat !== undefined) dulled(material.color, coat.dull);
  const coating: Readonly<Record<string, IUniform>> = coat === undefined ? {} : { ...coatUniforms(coat, material, enemy.tint) };
  const previous = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    patchEnemyShader(shader, { uBlood: { value: colour }, uHide: { value: hide }, uPatina: { value: patina }, ...inner, uInnerLevel: level, ...wounded, uWounds: wounds, ...coating }, coat !== undefined);
  };
  const own: string = coat === undefined ? '-enemy' : '-enemy-coat';
  material.customProgramCacheKey = (): string => key + own;
}

export function finishCrest(material: MeshStandardMaterial, level: IUniform<number>): void {
  const previous = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    shader.uniforms['uInnerLevel'] = level;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float ember;\nvarying float vEmber;\nvoid main() {\nvEmber = ember;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vEmber;\nuniform float uInnerLevel;\nvoid main() {').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    if (vEmber < 0.0) {
      roughnessFactor = ${FINISH.clothRoughness};
      metalnessFactor = 0.0;
    }
    totalEmissiveRadiance += max(vEmber, 0.0) * diffuseColor.rgb * ${FINISH.crestLight} * smoothstep(0.0,${INNER_LIGHT.asleep.toFixed(3)},uInnerLevel);`);
  };
  material.customProgramCacheKey = (): string => key + '-boss-crest';
}
