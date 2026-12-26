import { Color, Vector4 } from 'three';
import type { BufferGeometry, MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { ArmourMaterial, Content, WearableDef } from '../../sim/content/types.ts';
import { BARE_SKIN, NETTED_SKIN, PAINTED_NAIL } from './bare-skin.ts';
import type { LoadedWearable } from './character-library.ts';

interface Enamel {
  readonly metal: string;
  readonly stone: string;
}

const FAMILIES: Readonly<Record<string, Enamel>> = {
  forkweather: { metal: '#ffda85', stone: '#58eaff' },
  millwheel: { metal: '#f6ac6a', stone: '#ff6432' },
  quietshot: { metal: '#ecd797', stone: '#55ffc0' },
  groundbreaker: { metal: '#ffc455', stone: '#ff4931' },
  mist_treader: { metal: '#d7eeff', stone: '#83adff' },
  unbroken_wheel: { metal: '#ffdf9a', stone: '#ff9942' },
  hillfall: { metal: '#eec585', stone: '#9aff65' },
  tumbler: { metal: '#eee3ff', stone: '#d675ff' },
  fencewright: { metal: '#ffb588', stone: '#ff689f' },
  uncounted: { metal: '#ffdd67', stone: '#fff1ad' },
};

const CRAFT = {
  anisotropy: 16,
  handSpan: 1.7,
  middle: 0.5,
  legSlope: -0.55,
  slope: 0.52,
  armourMetal: 0.28,
  pixelFloor: 0.001,
  wristCenter: 0.294,
  wristWidth: 0.6,
  peak: 0.27,
  rim: 0.007,
  widerRim: 0.006,
  pipingGap: 0.037,
  pipingWidth: 0.004,
  gemAspect: 1.45,
  bezel: 0.096,
  bezelWidth: 0.012,
  faceCore: 0.042,
  faceEdge: 0.067,
  repeat: 8.0,
  studWidth: 0.12,
  studOffset: 0.10,
  studSize: 0.022,
  weaveFrequency: 870.0,
  warpDepth: 14.0,
  warpFrequency: 72.0,
  grainNear: 0.9,
  grainFar: 2.6,
  fluteAngle: 0.45,
  fluteOffset: 0.145,
  fluteWidth: 0.005,
  fluteStrength: 0.75,
  inset: 0.021,
  insetExtra: 0.029,
  brightness: 1.04,
  grain: 0.055,
  shadow: 0.42,
  enamelShade: 0.54,
  enamelTint: 0.055,
  trimShade: 0.74,
  glint: 0.26,
  glintWidth: 0.009,
  commonMetal: 0.46,
  royalMetal: 0.92,
  sideFacet: 0.35,
  topFacet: 0.25,
  gemBase: 0.4,
  metalness: 0.64,
  smoothness: 0.84,
  roughness: 0.29,
  rimGlow: 0.23,
  gemGlow: 0.46,
  stoneGlow: 0.28,
  familyGlow: 0.58,
  metalDye: 0.18,
  undercoat: { tint: '#8398ae', roughness: 0.95, metalness: 0.14 },
  hideDye: 0.38,
  studGlow: 0.66,
  pipingGlow: 0.36,
};

const EDGING: Record<ArmourMaterial, string> = { cloth: '#bda27f', leather: '#bf8750', mail: '#bbcad5', plate: '#e4d0ad' };
const BANDS: Readonly<Record<string, number>> = { head: 0.58, chest: 0.69, legs: 0.32, feet: 0.78, hands: 0.43, neck: 0.29 };
const WIDTH = { man: 0.095, mage: 0.055, smallest: 0.01 };
const BINDINGS: ReadonlySet<string> = new Set(['lining', 'trim', 'strap', 'slit', 'oath_Peasant_Arms']);
const BARE: ReadonlySet<string> = new Set([BARE_SKIN, NETTED_SKIN, PAINTED_NAIL, 'hair', 'eyes', 'glass', 'lens', 'storm_heel', 'storm_filigree', 'dawn_wire', 'dawn_crystal', 'dawn_inlay']);

export interface ArmourFinish {
  readonly material: ArmourMaterial;
  readonly family: string | undefined;
}

const byContent: WeakMap<Content, Map<string, ArmourFinish>> = new WeakMap();

function finishes(content: Content): Map<string, ArmourFinish> {
  const result: Map<string, ArmourFinish> = new Map();
  for (const base of content.itemBases.values()) {
    const finish: ArmourFinish = { material: base.material ?? 'plate', family: base.power?.family };
    for (const id of [...base.wear, ...Array.from(base.wearByRig?.values() ?? []).flat()]) {
      result.set(id, finish);
      for (const fit of Object.values(content.wearables.get(id)?.fits ?? {})) result.set(fit, finish);
    }
  }
  const coat: ArmourFinish | undefined = result.get('traveller_coat');
  if (coat !== undefined) result.set('traveller_coat_closed', coat);
  for (const layer of content.baseLayers.values()) {
    for (const id of layer) {
      const region: string | undefined = content.wearables.get(id)?.region;
      if (region === undefined || region === 'hair' || region === 'beard' || result.has(id)) continue;
      result.set(id, { material: region === 'feet' ? 'leather' : 'cloth', family: undefined });
    }
  }
  return result;
}

export function finishOf(content: Content, def: WearableDef): ArmourFinish | undefined {
  let index: Map<string, ArmourFinish> | undefined = byContent.get(content);
  if (index === undefined) {
    index = finishes(content);
    byContent.set(content, index);
  }
  return index.get(def.id);
}

const DECLARE: string = `
varying vec3 vArmour;
uniform vec3 uEdging;
uniform vec3 uStone;
uniform vec4 uPanel;
uniform vec4 uCraft;
varying float vPlainPanel;
uniform bool uFineWeave;
float armourLine(float d, float w) {
  float pixel = max(fwidth(d), ${CRAFT.pixelFloor});
  return clamp((w - abs(d)) / pixel + 0.5, 0.0, 1.0) * min(1.0, 2.0*w/pixel);
}
void main() {`;

const INLAY: string = `
#include <metalnessmap_fragment>
{
  float motif = 1.0 - vPlainPanel;
  float royal = uCraft.x * motif;
  float h = (vArmour.y - uPanel.x) / uPanel.y;
  float across = abs(abs(vArmour.x) - uPanel.z) / uPanel.y;
  if (uCraft.y > 0.0) {
    across = abs(h-${CRAFT.wristCenter}) * ${CRAFT.wristWidth};
    h = (uCraft.y - abs(vArmour.x)) / uPanel.y;
  }
  float rise = min(across,${CRAFT.peak});
  float seam = h - uPanel.w - rise * uCraft.z;
  float edge = abs(seam);
  float rim = armourLine(edge,${CRAFT.rim} + royal*${CRAFT.widerRim});
  float piping = royal * armourLine(abs(seam)-${CRAFT.pipingGap},${CRAFT.pipingWidth});
  float shield = across*${CRAFT.gemAspect} + abs(h-uPanel.w);
  float bezel = armourLine(shield-${CRAFT.bezel},${CRAFT.bezelWidth});
  float face = 1.0-smoothstep(${CRAFT.faceCore},${CRAFT.faceEdge},shield);
  float chain = abs(fract(across*${CRAFT.repeat.toFixed(1)}+0.5)-0.5)*${CRAFT.studWidth}+abs(seam+${CRAFT.studOffset});
  float studs = armourLine(chain,${CRAFT.studSize});
  float metal = max(rim, max(piping, royal*max(bezel,studs)));
  float phase = ${CRAFT.weaveFrequency.toFixed(1)}*vArmour.y + ${CRAFT.warpDepth.toFixed(1)}*sin(vArmour.x*${CRAFT.warpFrequency.toFixed(1)});
  float grain = sin(phase) * (1.0-smoothstep(${CRAFT.grainNear},${CRAFT.grainFar},fwidth(phase)));
  if (uFineWeave) {
    vec2 thread = vec2(vArmour.x + 0.65 * vArmour.z, vArmour.y) * vec2(1990.0, 2240.0);
    vec2 waves = thread.x + thread.y * vec2(1.22, -0.78);
    vec2 detail = 1.0 - smoothstep(vec2(${CRAFT.grainNear}), vec2(${CRAFT.grainFar}), fwidth(waves));
    grain = 0.18 * grain + 0.27 * dot(detail, sin(waves));
  }
  float fluting = armourLine(abs(seam) + ${CRAFT.fluteAngle}*across - ${CRAFT.fluteOffset},${CRAFT.fluteWidth});
  metal = motif * max(metal, royal*fluting*${CRAFT.fluteStrength});
  float inset = motif * armourLine(edge,${CRAFT.inset} + royal*${CRAFT.insetExtra});
  vec3 base = diffuseColor.rgb * (${CRAFT.brightness} + grain*${CRAFT.grain} - inset*${CRAFT.shadow});
  base = mix(base, base*${CRAFT.enamelShade} + uStone*${CRAFT.enamelTint}, royal);
  vec3 trim = uEdging * (${CRAFT.trimShade}+${CRAFT.glint}*armourLine(edge,${CRAFT.glintWidth}));
  diffuseColor.rgb = mix(base,trim,metal*mix(${CRAFT.commonMetal},${CRAFT.royalMetal},royal));
  vec2 cut = vec2(across - abs(h-uPanel.w), h-uPanel.w);
  vec2 width = max(fwidth(cut), vec2(${CRAFT.pixelFloor}));
  float facet = dot(smoothstep(-width, width, cut), vec2(${CRAFT.sideFacet}, ${CRAFT.topFacet}));
  diffuseColor.rgb = mix(diffuseColor.rgb,uStone*(${CRAFT.gemBase}+facet),face*royal);
  metalnessFactor = mix(max(metalnessFactor,uCraft.w),${CRAFT.metalness},metal);
  roughnessFactor = mix(roughnessFactor*${CRAFT.smoothness},${CRAFT.roughness},metal);
  totalEmissiveRadiance += royal*(uEdging*metal*${CRAFT.rimGlow} + uStone*(face*(${CRAFT.gemGlow}+facet)+studs*${CRAFT.studGlow}+piping*${CRAFT.pipingGlow}));
}`;

export type ArmourPanel = 'plainPanel' | '1.0' | '0.0';

export function armourPanel(material: string, region: string, geometry: BufferGeometry, relief: boolean = false): ArmourPanel | null {
  if (BARE.has(material) || material.startsWith('forge_')) return null;
  if (relief || region === 'neck' || BINDINGS.has(material)) return '1.0';
  return geometry.hasAttribute('plainPanel') ? 'plainPanel' : '0.0';
}

export function finishArmour(material: MeshStandardMaterial, geometry: BufferGeometry, worn: LoadedWearable): void {
  const finish: ArmourFinish | undefined = worn.finish;
  const tailored: boolean = worn.def.overlay?.frame === worn.frame;
  const pigment: string | undefined = tailored ? worn.def.overlay?.dyes?.[material.name] : undefined;
  if (material.name.startsWith('forge_')) {
    const enamel = finish?.family === undefined ? undefined : FAMILIES[finish.family];
    if (material.name === 'forge_jewel') {
      material.color.set(enamel?.stone ?? pigment ?? '#49ebf2');
      material.emissive.copy(material.color).multiplyScalar(enamel === undefined ? CRAFT.stoneGlow : CRAFT.familyGlow);
    } else if (pigment !== undefined) {
      material.color.set(pigment);
    } else {
      const dye: number = material.metalness > 0 ? CRAFT.metalDye : CRAFT.hideDye;
      material.color.lerp(new Color(material.name === 'forge_trim' && enamel !== undefined ? enamel.metal : '#ffffff'), 1 - dye);
    }
    return;
  }
  if (tailored && material.name === 'mask_iron:solid') {
    material.color.multiply(new Color(CRAFT.undercoat.tint));
    material.roughness = CRAFT.undercoat.roughness;
    material.metalness = CRAFT.undercoat.metalness;
  } else if (pigment !== undefined) {
    material.color.multiply(new Color(pigment));
  }
  const panelInput: ArmourPanel | null = armourPanel(material.name, worn.def.region, geometry, tailored);
  if (finish === undefined || panelInput === null) return;
  if (geometry.boundingBox === null) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (bounds === null || bounds.isEmpty()) return;
  for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) {
    if (map !== null && map.anisotropy < CRAFT.anisotropy) {
      map.anisotropy = CRAFT.anisotropy;
      map.needsUpdate = true;
    }
  }
  const region: string = worn.def.region;
  const hands: boolean = region === 'hands';
  const leg: boolean = region === 'feet' || region === 'legs';
  const offset: number = worn.frame === 'mage' ? WIDTH.mage : WIDTH.man;
  const span: number = Math.max(WIDTH.smallest, bounds.max.y - bounds.min.y);
  const panel: Vector4 = new Vector4(bounds.min.y, hands ? span * CRAFT.handSpan : span, leg ? offset : 0, BANDS[region] ?? CRAFT.middle);
  const enamel: Enamel | undefined = finish.family === undefined ? undefined : FAMILIES[finish.family];
  const hard: boolean = finish.material === 'plate' || finish.material === 'mail';
  const craft: Vector4 = new Vector4(enamel === undefined ? 0 : 1, hands ? bounds.max.x : 0, leg ? CRAFT.legSlope : CRAFT.slope, hard && !tailored ? CRAFT.armourMetal : 0);
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    shader.uniforms['uPanel'] = { value: panel };
    shader.uniforms['uFineWeave'] = { value: finish.material === 'cloth' };
    shader.uniforms['uCraft'] = { value: craft };
    shader.uniforms['uEdging'] = { value: new Color(enamel?.metal ?? EDGING[finish.material]) };
    shader.uniforms['uStone'] = { value: new Color(enamel?.stone ?? '#000000') };
    const attribute: string = panelInput === 'plainPanel' ? 'attribute float plainPanel;' : '';
    shader.vertexShader = shader.vertexShader.replace('void main() {', `${attribute}
varying float vPlainPanel;
varying vec3 vArmour;
void main() {
vPlainPanel = ${panelInput};
vArmour = position;`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', DECLARE).replace('#include <metalnessmap_fragment>', INLAY);
  };
  material.customProgramCacheKey = (): string => key + '-armour-inlay-' + panelInput;
}
