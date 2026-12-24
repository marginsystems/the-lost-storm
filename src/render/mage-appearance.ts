import type { IUniform, Object3D } from 'three';
import { Color, Mesh, MeshStandardMaterial } from 'three';
import { BOUNCE_THREE } from '../three-kit/bounce-light/three-adapter.ts';
import { NETTED_SKIN } from './bare-skin.ts';
import { EYE_SWATCHES, HAIR_SWATCHES } from './hero-appearance.ts';
import { shadeFarNet } from './net-shade.ts';
import type { HairCover } from './hair-cover.ts';
import { CREATOR_HAIR, type HeroAppearance } from '../../sim/appearance.ts';
import { mageLook, type MageLookId } from '../../sim/mage-looks.ts';

type MageHair = 'MageHairSwept' | 'MageHairCollar';
type MageDyes = readonly [hairShade: string, hairLight: string, clothShade: string, clothLight: string, trim: string];

interface MageDesign {
  readonly dye: MageDyes;
  readonly hair: MageHair | null;
}

interface MorphControl {
  readonly name: MageHair;
  readonly influences: number[];
  readonly index: number;
}

export interface MageAppearance {
  dye(material: MeshStandardMaterial): void;
  setHairCover(cover: HairCover): void;
  set(appearance?: HeroAppearance): void;
}

const DESIGNS: Readonly<Record<Exclude<MageLookId, 'ember'>, MageDesign>> = {
  frostveil: { dye: ['#38455f', '#e6e7f5', '#221e39', '#5966ac', '#d3e7f1'], hair: 'MageHairCollar' },
  briarwatch: { dye: ['#102b32', '#74c7ab', '#172622', '#58794a', '#c59c58'], hair: 'MageHairSwept' },
  'crimson-vow': { dye: ['#421b29', '#df786b', '#310e24', '#8c3651', '#dcc278'], hair: null },
  tideglass: { dye: ['#1c3444', '#85c9de', '#15303a', '#4f8c9c', '#c1dde5'], hair: 'MageHairSwept' },
  'ash-rose': { dye: ['#462833', '#e2b1c2', '#272331', '#756078', '#d7aaa0'], hair: 'MageHairCollar' },
  'gilded-dusk': { dye: ['#605038', '#f5d79b', '#21182e', '#66529b', '#e7c66f'], hair: null },
  obsidian: { dye: ['#171725', '#71749b', '#222229', '#65524c', '#bc8668'], hair: 'MageHairSwept' },
};

interface LightCeiling {
  readonly knee: number;
  readonly most: number;
}

export const MAGE_LIGHT = {
  hair: { knee: 0.17, most: 0.5 },
  hairFloor: 0.15,
  hairFill: 4,
  hairFillTo: 0.16,
  skin: { knee: 0.45, most: 0.95 },
  faceLift: 1.85,
  faceLiftTo: 0.62,
  faceFloor: 0.2,
  faceFill: 7,
  faceFrom: -0.02,
  faceTo: 0.02,
  faceWarmTo: 0.34,
  faceWarm: [1.1, 0.97, 0.92],
  trim: { knee: 0.45, most: 0.95 },
  trimFrom: 0.16,
  trimTo: 0.42,
  strandShade: 0.55,
  strandLight: 1.15,
  strandFrom: 0.05,
  strandTo: 0.42,
  sheenWhite: 0.2,
  sheenStrength: 1.2,
} as const;

const MORPHS: readonly MageHair[] = ['MageHairSwept', 'MageHairCollar'];
const HELM_MORPH: string = 'MageHairHelm';
const CROWN_NODE: string = 'hair_crown';
const HOOD_NODE: string = 'hair_hood';
const MAP: string = '#include <map_fragment>';
const LIGHTS_END: string = '#include <lights_fragment_end>';
const COLOR: string = '#include <color_fragment>';
const ALL_LIGHT: string = BOUNCE_THREE.fragmentTotalDiffuse;
const LUMA: string = 'vec3( 0.2126, 0.7152, 0.0722 )';

export function ceilingLight(received: number, ceiling: LightCeiling): number {
  const room: number = ceiling.most - ceiling.knee;
  return received <= ceiling.knee ? received : ceiling.knee + room * (1 - Math.exp(-(received - ceiling.knee) / room));
}

export function ceilingShader(ceiling: LightCeiling, share: string | null = null): string {
  const knee: string = ceiling.knee.toFixed(3);
  const room: string = (ceiling.most - ceiling.knee).toFixed(3);
  return [
    '{',
    `  float received = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, ${LUMA} ) / max( 0.0001, dot( diffuseColor.rgb, ${LUMA} ) );`,
    `  float held = received <= ${knee} ? 1.0 : ( ${knee} + ${room} * ( 1.0 - exp( ( ${knee} - received ) / ${room} ) ) ) / received;`,
    ...(share === null ? [] : [`  held = mix( 1.0, held, ${share} );`]),
    '  reflectedLight.directDiffuse *= held;',
    '  reflectedLight.indirectDiffuse *= held;',
    '}',
  ].join('\n');
}

const TRIM_SHARE: string = `smoothstep( ${MAGE_LIGHT.trimFrom.toFixed(2)}, ${MAGE_LIGHT.trimTo.toFixed(2)}, dot( diffuseColor.rgb, ${LUMA} ) )`;
export const TRIM_CEILING: string = ceilingShader(MAGE_LIGHT.trim, TRIM_SHARE);

const HAIR_STRANDS: string = [
  COLOR,
  '#ifdef USE_MAP',
  `  diffuseColor.rgb *= mix( ${MAGE_LIGHT.strandShade.toFixed(2)}, ${MAGE_LIGHT.strandLight.toFixed(2)}, smoothstep( ${MAGE_LIGHT.strandFrom.toFixed(2)}, ${MAGE_LIGHT.strandTo.toFixed(2)}, dot( sampledDiffuseColor.rgb, ${LUMA} ) ) );`,
  '#endif',
].join('\n');

export function hairFill(struck: number, around: number): number {
  const gain: number = Math.min(MAGE_LIGHT.hairFill, Math.max(1, MAGE_LIGHT.hairFloor / Math.max(0.0001, around)));
  const lit: number = Math.min(1, Math.max(0, struck / MAGE_LIGHT.hairFillTo));
  return gain + (1 - gain) * lit * lit * (3 - 2 * lit);
}

export const HAIR_FILL: string = [
  '{',
  `  float tint = max( 0.0001, dot( diffuseColor.rgb, ${LUMA} ) );`,
  `  float struck = dot( reflectedLight.directDiffuse, ${LUMA} ) / tint;`,
  `  float around = max( 0.0001, dot( reflectedLight.indirectDiffuse, ${LUMA} ) / tint );`,
  `  float gain = clamp( ${MAGE_LIGHT.hairFloor.toFixed(3)} / around, 1.0, ${MAGE_LIGHT.hairFill.toFixed(1)} );`,
  `  reflectedLight.indirectDiffuse *= mix( gain, 1.0, smoothstep( 0.0, ${MAGE_LIGHT.hairFillTo.toFixed(3)}, struck ) );`,
  '}',
].join('\n');

export const MAGE_HAIR_SHEEN: string = [
  HAIR_FILL,
  ceilingShader(MAGE_LIGHT.hair),
  '{',
  '  vec3 hView = normalize( vViewPosition );',
  '  vec3 hAxis = vec3( 0.0, 1.0, 0.0 );',
  '  vec3 hTangent = ( hAxis - normal * normal.y ) * inversesqrt( max( 0.0001, 1.0 - normal.y * normal.y ) );',
  '  vec3 hHalf = normalize( hView + normalize( vec3( 0.20, 0.88, 0.43 ) ) );',
  '  float tDotH = clamp( dot( hTangent, hHalf ), -1.0, 1.0 );',
  '  float sinTH1 = clamp( sqrt( max( 0.0, 1.0 - tDotH * tDotH ) ), 0.0, 1.0 );',
  '  float tShift = clamp( tDotH + 0.16, -1.0, 1.0 );',
  '  float sinTH2 = clamp( sqrt( max( 0.0, 1.0 - tShift * tShift ) ), 0.0, 1.0 );',
  '  float edgeFactor = 1.0 - clamp( dot( hView, normal ), 0.0, 1.0 );',
  '  float edgeGlow = edgeFactor * edgeFactor * edgeFactor;',
  '  float hairHalo = pow( sinTH1, 42.0 ) * 0.32 + pow( sinTH2, 10.0 ) * 0.15 + edgeGlow * 0.27;',
  '  float sceneLit = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3( 0.299, 0.587, 0.114 ) );',
  '  float strandBias = smoothstep( 0.04, 0.36, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );',
  '  float frontFace = gl_FrontFacing ? 1.0 : mix(0.20, 1.0, join);',
  '  vec3 sheenColor = mix( diffuseColor.rgb, vec3( 1.0, 0.96, 0.92 ), ' + MAGE_LIGHT.sheenWhite.toFixed(2) + ' );',
  '  reflectedLight.directSpecular += sheenColor * hairHalo * sceneLit * mix( 0.55, 1.15, strandBias ) * frontFace * ' + MAGE_LIGHT.sheenStrength.toFixed(2) + ';',
  '}',
  ALL_LIGHT,
].join('\n');
const ROOT_VARYING: string = 'varying vec3 vHairRest;\nvarying vec3 vCrownNormal;';
export const MAGE_ROOT_VERTEX: string = [
  '#include <begin_vertex>',
  'vHairRest = position;',
  'vec3 crownNormal = vec3(position.x * 10.5, 0.22 + 8.0 * max(0.0, position.y - 1.405), -1.0);',
  'vec3 scalp = (position - vec3(0.0, 1.416, -0.025)) * vec3(13.5, 10.0, 9.5);',
  'crownNormal = mix(crownNormal, scalp, smoothstep(-0.090, -0.022, position.z));',
  '#ifdef USE_SKINNING',
  '  crownNormal = mat3(skinMatrix) * crownNormal;',
  '#endif',
  'vCrownNormal = normalMatrix * crownNormal;',
].join('\n');
export const MAGE_ROOT_BLEND: string = [
  MAP,
  '  float join = 0.0;',
  '#ifdef USE_MAP',
  '  float front = smoothstep(-0.089, -0.025, vHairRest.z);',
  '  float fringe = smoothstep(0.025, 0.070, vHairRest.z);',
  '  float rearRoot = smoothstep(1.285, 1.37, vHairRest.y);',
  '  float sideRoot = smoothstep(1.322, 1.399, vHairRest.y - fringe * 0.022);',
  '  float top = 1.0 - smoothstep(1.442 + front * 0.039, 1.515, vHairRest.y);',
  '  join = mix(rearRoot, sideRoot, front) * top;',
  '  float sweep = vHairRest.x * 14.0 + 0.06 * sin(32.0 * vHairRest.y + 12.0 * vHairRest.x);',
  '  float temple = atan(abs(vHairRest.x) + 0.0001, vHairRest.z + 0.025);',
  '  float arc = sign(vHairRest.x) * (4.0 - temple * 1.27324);',
  '  sweep = mix(sweep, arc + fringe * (vHairRest.y - 1.43) * 4.0, front);',
  '  vec2 flow = vec2(0.395 + 0.03 * abs(fract(sweep + 0.26) * 2.0 - 1.0), 0.21 + (1.42 - vHairRest.y) * 0.74);',
  '  vec3 strand = texture2D(map, flow).rgb;',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * strand, join);',
  '  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, strand, join);',
  '#endif',
].join('\n');
const FACE_COORDINATE: string = 'varying vec3 vMageRest;';
const FACE_DETAIL: string = `
{
  if (uMageDyed > 0.5 && vMapUv.y < 0.047 && vMageRest.y > 1.395 && vMageRest.z > 0.05) {
    diffuseColor.rgb = mix(uMageHairShade, uMageHairLight, 0.18 + 0.22 * sampledDiffuseColor.g);
  }
}`;
const EYE_DETAIL: string = `
{
  vec2 center = vec2(vMapUv.x < 0.5 ? 0.261 : 0.739, 0.545);
  vec2 eye = (vMapUv - center) / vec2(0.219, 0.34);
  float radius = length(eye);
  float lidShade = 0.62 + 0.38 * smoothstep(-0.8, 0.05, eye.y);
  float depth = lidShade * (1.0 - 0.3 * smoothstep(0.8, 1.0, radius));
  reflectedLight.directDiffuse *= depth;
  reflectedLight.indirectDiffuse *= depth;
  vec2 look = normalize(vViewPosition).xy * 0.11;
  vec2 glint = eye - vec2(-0.3, -0.36) - look;
  vec2 echo = eye - vec2(0.34, 0.42) - look;
  float width = max(0.025, fwidth(glint.x));
  float sparkle = (1.0 - smoothstep(0.19 - width, 0.19 + width, length(glint))) * min(1.0, 0.20 / width);
  sparkle += 0.55 * (1.0 - smoothstep(0.1 - width, 0.1 + width, length(echo))) * min(1.0, 0.20 / width);
  vec3 incident = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  reflectedLight.directSpecular += vec3(1.0, 0.98, 0.94) * sparkle * min(1.3, 0.14 + 6.0 * length(incident));
}`;
const SHADER_HEADER: string = [
  'uniform float uMageDyed;',
  'uniform vec3 uMageHairShade;',
  'uniform vec3 uMageHairLight;',
  'uniform vec3 uMageClothShade;',
  'uniform vec3 uMageClothLight;',
  'uniform vec3 uMageTrim;',
  'uniform vec3 uMageIris;',
].join('\n');

const DYE_BODY: ReadonlyMap<string, string> = new Map<string, string>([
  ['hair', [
    '    float tone = smoothstep(0.035, 0.40, source.g);',
    '    diffuseColor.rgb = mix(uMageHairShade, uMageHairLight, tone);',
  ].join('\n')],
  ['outfit', [
    '    float tone = clamp(sqrt(lightness) * 3.7, 0.0, 1.0);',
    '    float dyedCloth = smoothstep(0.008, 0.044, source.r - source.b);',
    '    float warmTrim = smoothstep(0.075, 0.24, source.g - source.b) * smoothstep(0.14, 0.40, lightness);',
    '    vec3 cloth = mix(uMageClothShade, uMageClothLight, tone);',
    '    vec3 trim = uMageTrim * mix(0.25, 1.0, tone);',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, cloth, max(0.20 * tone, dyedCloth));',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, trim, warmTrim);',
  ].join('\n')],
  ['eyes', [
    '    float iris = smoothstep(0.015, 0.09, source.r - max(source.g, source.b));',
    '    vec3 eyeDye = uMageIris * mix(0.12, 1.55, sqrt(lightness));',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, eyeDye, iris);',
  ].join('\n')],
]);

function shadeBody(dye: string): string {
  return [
    MAP,
    '#ifdef USE_MAP',
    '  if (uMageDyed > 0.5) {',
    '    vec3 source = sampledDiffuseColor.rgb;',
    '    float lightness = max(0.0, dot(source, vec3(0.2126, 0.7152, 0.0722)));',
    dye,
    '  }',
    '#endif',
  ].join('\n');
}

export const FACE_LIGHT: string = [
  '{',
  `  float received = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, ${LUMA} ) / max( 0.0001, dot( diffuseColor.rgb, ${LUMA} ) );`,
  `  float front = smoothstep( ${MAGE_LIGHT.faceFrom.toFixed(3)}, ${MAGE_LIGHT.faceTo.toFixed(3)}, vMageRest.z );`,
  `  float gain = max( mix( ${MAGE_LIGHT.faceLift.toFixed(2)}, 1.0, smoothstep( 0.0, ${MAGE_LIGHT.faceLiftTo.toFixed(2)}, received ) ), min( ${MAGE_LIGHT.faceFloor.toFixed(2)} / max( 0.0001, received ), ${MAGE_LIGHT.faceFill.toFixed(1)} ) );`,
  `  vec3 warmth = mix( vec3( ${MAGE_LIGHT.faceWarm.map((part: number): string => part.toFixed(2)).join(', ')} ), vec3( 1.0 ), smoothstep( 0.0, ${MAGE_LIGHT.faceWarmTo.toFixed(2)}, received ) );`,
  '  vec3 lift = mix( vec3( 1.0 ), gain * warmth, front );',
  '  reflectedLight.directDiffuse *= lift;',
  '  reflectedLight.indirectDiffuse *= lift;',
  '}',
].join('\n');

function holdSkinLight(entry: MeshStandardMaterial): void {
  const compile: MeshStandardMaterial['onBeforeCompile'] = entry.onBeforeCompile.bind(entry);
  const key: string = entry.customProgramCacheKey();
  entry.onBeforeCompile = (shader, renderer): void => {
    compile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(ALL_LIGHT, `${ceilingShader(MAGE_LIGHT.skin)}\n${ALL_LIGHT}`);
  };
  entry.customProgramCacheKey = (): string => `${key}-mage-bare-skin`;
}

export function createMageAppearance(model: Object3D, appearance?: HeroAppearance): MageAppearance {
  const enabled: IUniform<number> = { value: 0 };
  const hairShade: IUniform<Color> = { value: new Color() };
  const hairLight: IUniform<Color> = { value: new Color() };
  const clothShade: IUniform<Color> = { value: new Color() };
  const clothLight: IUniform<Color> = { value: new Color() };
  const trim: IUniform<Color> = { value: new Color() };
  const hairEnabled: IUniform<number> = { value: 0 };
  const eyesEnabled: IUniform<number> = { value: 0 };
  const iris: IUniform<Color> = { value: new Color() };
  const uniforms = { uMageIris: iris, uMageHairShade: hairShade, uMageHairLight: hairLight, uMageClothShade: clothShade, uMageClothLight: clothLight, uMageTrim: trim };
  const morphs: MorphControl[] = [];
  const helmMorphs: { readonly influences: number[]; readonly index: number }[] = [];
  const dyed: WeakSet<MeshStandardMaterial> = new WeakSet();
  const dye = (entry: MeshStandardMaterial): void => {
    if (dyed.has(entry)) return;
    if (entry.name === NETTED_SKIN) {
      dyed.add(entry);
      holdSkinLight(entry);
      shadeFarNet(entry);
      return;
    }
    const isFace: boolean = entry.name === 'skin';
    const recipe: string | undefined = isFace ? FACE_DETAIL : DYE_BODY.get(entry.name);
    if (recipe === undefined || (entry.map === null && !isFace)) return;
    dyed.add(entry);
    if (entry.map === null) {
      holdSkinLight(entry);
      return;
    }
    const compile: MeshStandardMaterial['onBeforeCompile'] = entry.onBeforeCompile.bind(entry);
    const key: string = entry.customProgramCacheKey();
    const body: string = isFace ? `${MAP}\n#ifdef USE_MAP\n${recipe}\n#endif` : shadeBody(recipe);
    const isHair: boolean = entry.name === 'hair';
    entry.onBeforeCompile = (shader, renderer): void => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, uniforms, { uMageDyed: isHair || isFace ? hairEnabled : entry.name === 'eyes' ? eyesEnabled : enabled });
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${SHADER_HEADER}\nvoid main() {`)
        .replace(MAP, body);
      if (isFace) {
        shader.vertexShader = FACE_COORDINATE + '\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMageRest = position;');
        shader.fragmentShader = FACE_COORDINATE + '\n' + shader.fragmentShader.replace(ALL_LIGHT, `${FACE_LIGHT}\n${ceilingShader(MAGE_LIGHT.skin)}\n${ALL_LIGHT}`);
      }
      if (entry.name === 'outfit') shader.fragmentShader = shader.fragmentShader.replace(ALL_LIGHT, `${TRIM_CEILING}\n${ALL_LIGHT}`);
      if (entry.name === 'eyes') {
        shader.fragmentShader = shader.fragmentShader.replace(LIGHTS_END, `${LIGHTS_END}\n#ifdef USE_MAP\n${EYE_DETAIL}\n#endif`);
      }
      if (isHair) {
        shader.vertexShader = ROOT_VARYING + '\n' + shader.vertexShader.replace('#include <begin_vertex>', MAGE_ROOT_VERTEX);
        shader.fragmentShader = ROOT_VARYING + '\n' + shader.fragmentShader
          .replace(MAP, MAGE_ROOT_BLEND)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n#ifdef USE_MAP\nnormal = normalize(mix(normal, normalize(vCrownNormal), join));\n#endif')
          .replace(COLOR, HAIR_STRANDS)
          .replace(ALL_LIGHT, MAGE_HAIR_SHEEN);
      }
    };
    entry.customProgramCacheKey = (): string => `${key}-mage-${entry.name}`;
  };
  const hair: Object3D | undefined = model.getObjectByName('hair');
  const hairCrown: Object3D | undefined = model.getObjectByName(CROWN_NODE);
  const hairHood: Object3D | undefined = model.getObjectByName(HOOD_NODE);
  model.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const weights: number[] | undefined = node.morphTargetInfluences;
    const targets: Record<string, number> | undefined = node.morphTargetDictionary;
    if (weights !== undefined && targets !== undefined) {
      for (const name of MORPHS) {
        const index: number | undefined = targets[name];
        if (index !== undefined) morphs.push({ name, influences: weights, index });
      }
      const helmIndex: number | undefined = targets[HELM_MORPH];
      if (helmIndex !== undefined) helmMorphs.push({ influences: weights, index: helmIndex });
    }
    const materials: readonly unknown[] = Array.isArray(node.material) ? node.material : [node.material];
    for (const entry of materials) if (entry instanceof MeshStandardMaterial) dye(entry);
  });
  let activeHair: MageHair | null = null;
  let hairCover: HairCover = 'none';
  const syncHair = (): void => {
    const open: boolean = hairCover === 'none';
    if (hair !== undefined) hair.visible = open || helmMorphs.length > 0;
    if (hairCrown !== undefined) hairCrown.visible = open;
    if (hairHood !== undefined) hairHood.visible = hairCover === 'hood';
    for (const { influences, index } of helmMorphs) influences[index] = Number(!open);
    for (const { name, influences, index } of morphs) influences[index] = Number(activeHair === name);
  };
  const set = (next?: HeroAppearance): void => {
    const id: MageLookId = mageLook(next?.mageLook).id;
    const design: MageDesign | undefined = id === 'ember' ? undefined : DESIGNS[id];
    enabled.value = design === undefined ? 0 : 1;
    if (design !== undefined) {
      const [lowHair, highHair, lowCloth, highCloth, trimColor] = design.dye;
      hairShade.value.set(lowHair);
      hairLight.value.set(highHair);
      clothShade.value.set(lowCloth);
      clothLight.value.set(highCloth);
      trim.value.set(trimColor);
    }
    const hairColor: string | undefined = next !== undefined && next.hairColor > 0 ? HAIR_SWATCHES[next.hairColor]?.color : undefined;
    const eyeColor: string | undefined = next !== undefined && next.eyeColor > 0 ? EYE_SWATCHES[next.eyeColor]?.color : undefined;
    hairEnabled.value = hairColor === undefined ? enabled.value : 1;
    eyesEnabled.value = eyeColor === undefined ? enabled.value : 1;
    if (hairColor !== undefined) {
      hairShade.value.set(hairColor).multiplyScalar(0.16);
      hairLight.value.set(hairColor).multiplyScalar(1.85);
    }
    if (eyeColor !== undefined) iris.value.set(eyeColor).multiplyScalar(1.6);
    else iris.value.copy(hairLight.value);
    const style: string | undefined = CREATOR_HAIR.woman[(next?.hairStyle ?? 0) - 1]?.id;
    activeHair = style === undefined ? design?.hair ?? null : MORPHS.find((name: MageHair): boolean => name === style) ?? null;
    syncHair();
  };
  set(appearance);
  return {
    dye,
    set,
    setHairCover(cover: HairCover): void {
      hairCover = cover;
      syncHair();
    },
  };
}
