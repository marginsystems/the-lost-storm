import { patchLandscape } from './landscape.ts';
import { withoutMetal } from '../three-kit/no-metal.ts';
import { patchRainShader, RAIN_COAT } from './rain-coat.ts';
import type { IUniform, Texture, WebGLProgramParametersWithUniforms } from 'three';
import { Color, DataTexture, MeshStandardMaterial, RGBAFormat, ShaderChunk, UnsignedByteType, Vector2, Vector4 } from 'three';
import type { SurfaceGlow } from '../../sim/content/types.ts';
import { FLOOR_STACK } from './floor-stack.ts';
import { nearLampsOnly } from './far-light.ts';
import { calmGlints, HERO_GLINT_HEAD, HERO_GLINT_UNIFORMS } from './hero-glint.ts';
import { GLOW_CLOCK, GLOW_HELPERS, glowFragment, glowKey } from './surface-glow.ts';
import { clampedWet, GROUND_EDGE, WET_GROUND, wetGroundFragment } from './wet-ground.ts';
import type { WetGroundParts } from './wet-ground.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import { glsl } from './glsl.ts';
import { isLava, LAVA, LAVA_KIND, lavaHelpers, lavaKind, lavaSight, lavaUniforms } from './lava-liquid.ts';
import type { StillLayers } from './still-water.ts';
import { layOverLandscape, STILL_ANCHOR, STILL_UNIFORMS, stillBody, stillHead, stillHeroGlint, stillKey, stillNormal, stillShine } from './still-water.ts';
import { renderBudget } from '../mobile/quality.ts';

export const FLOOR_MATERIAL = {
  least: 0.004,
  solidFrom: 0.999,
  greyWeight: 0.333,
  greyLeast: 0.02,
  occlusion: 1.12,
  faint: 0.02,
} as const;

export const FLOOR_SIZE = {
  stretch: 0.6,
  least: 1e-10,
} as const;

export interface FloorLayerLook {
  readonly tint: string;
  readonly shade: number;
  readonly roughness: number;
  readonly normalScale: number;
  readonly scale: number;
  readonly glow: SurfaceGlow | null;
  readonly still?: boolean;
  readonly sheet?: boolean;
}

export interface FloorLayout {
  readonly layers: readonly FloorLayerLook[];
  readonly fringes: readonly number[];
  readonly blends: readonly number[];
  readonly fringeOrder: readonly number[];
  readonly blendOrder: readonly number[];
  readonly wet: number;
  readonly tiled: boolean;
}

export interface FloorMaterial {
  readonly material: MeshStandardMaterial;
  useArrays(colour: Texture, detail: Texture, size: number): void;
}

function onePixel(r: number, g: number, b: number): DataTexture {
  const texture: DataTexture = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, RGBAFormat, UnsignedByteType);
  texture.needsUpdate = true;
  return texture;
}

const FLAT_NORMAL: DataTexture = onePixel(128, 128, 255);
const FULL_LIGHT: DataTexture = onePixel(255, 255, 255);

export function glowLayerFunction(index: number, glow: SurfaceGlow): string {
  const body: string = glowFragment(glow)
    .replaceAll('#ifdef USE_MAP', '#if 1')
    .replace(/texture2D\( map, ([A-Za-z_]\w*), ([^()]+?) \)/g, 'floorMap( $1, layerId, layerLevel + $2 )')
    .replace(/texture2D\( map, ([A-Za-z_]\w*) \)/g, 'floorMap( $1, layerId, layerLevel )')
    .replaceAll('vMapUv', 'layerUv')
    .replaceAll('diffuseColor.rgb *=', 'albedo *=')
    .replaceAll('totalEmissiveRadiance +=', 'glow +=');
  return `void floorGlow${index}( vec2 layerUv, float layerId, float layerLevel, float groundShare, float groundCut, inout vec3 albedo, inout vec3 glow ) {\n${body}\n}`;
}

function tinted(layer: FloorLayerLook): SurfaceGlow | null {
  return isLava(layer.glow) ? null : layer.glow;
}

function hasLava(layout: FloorLayout): boolean {
  return layout.layers.some((layer: FloorLayerLook): boolean => isLava(layer.glow));
}

function glowDispatch(layout: FloorLayout): string {
  return layout.layers
    .map((layer: FloorLayerLook, index: number): string => (tinted(layer) === null ? '' : `  if ( layer == ${index} ) floorGlow${index}( layerUv, id, level, share, cut, albedo, glow );`))
    .filter((line: string): boolean => line !== '')
    .join('\n');
}

function stillLayers(layout: FloorLayout): StillLayers {
  const layers: number[] = layout.layers.flatMap((layer: FloorLayerLook, index: number): number[] => (layer.still === true ? [index] : []));
  return { layers, fringes: layout.fringeOrder.filter((slot: number): boolean => layers.includes(layout.fringes[slot] ?? -1)) };
}

function hasStill(layout: FloorLayout): boolean {
  return stillLayers(layout).layers.length > 0;
}

const SLOT_LANES: readonly string[] = ['vFringeLow', 'vFringeHigh', 'vBlendLow', 'vBlendHigh'];

interface SlotMix {
  readonly name: string;
  readonly count: number;
  readonly low: string;
  readonly high: string;
  readonly layers: string;
  readonly order: string;
  readonly tiled: boolean;
  readonly lava: boolean;
}

function lavaSlot(low: string, high: string): readonly string[] {
  const pick = (suffix: string): string => `( slot < ${FLOOR_STACK.lanes} ? ${low}${suffix}[ slot ] : ${high}${suffix}[ slot - ${FLOOR_STACK.lanes} ] )`;
  return [
    `  vec2 lava = uLayerLava[ int( LAYERS[ slot ] + 0.5 ) ];`,
    `  if ( lava.x > ${glsl((LAVA_KIND.vein + LAVA_KIND.pool) / 2)} ) {`,
    `    float inside = ( weight - floorCut ) * ${glsl(LAVA.poolReach)};`,
    `    if ( inside > lavaPool.x ) { lavaPool.x = inside; lavaRise = lavaSlope( ${pick('X')}, ${pick('Y')}, lavaStepX, lavaStepY ) * ${glsl(LAVA.poolReach)}; }`,
    '    lavaPool.yz += vec2( lava.y, 1.0 ) * weight;',
    '    continue;',
    '  }',
  ];
}

function slotMix(mix: SlotMix): string {
  const { name, count, low, high, layers, order, tiled, lava } = mix;
  const cover: string = `float cover = part ? weight * smoothstep( cut - ${glsl(GROUND_EDGE.soft)}, cut + ${glsl(GROUND_EDGE.soft)}, share ) : 1.0;`;
  const layer: string = `FloorLayer ${name} = floorLayer( ${layers}[ slot ], share, cut );`;
  return [
    `for ( int step = ${count - 1}; step >= 0; step -- ) {`,
    `  int slot = int( ${order}[ step ] + 0.5 );`,
    `  float weight = slot < ${FLOOR_STACK.lanes} ? ${low}[ slot ] : ${high}[ slot - ${FLOOR_STACK.lanes} ];`,
    `  if ( weight <= ${glsl(FLOOR_MATERIAL.least)} ) continue;`,
    ...(lava ? lavaSlot(low, high).map((line: string): string => line.replace('LAYERS', layers)) : []),
    `  bool part = weight < ${glsl(FLOOR_MATERIAL.solidFrom)};`,
    '  float share = part ? weight : 1.0;',
    '  float cut = part ? floorCut : 0.0;',
    ...(tiled && !lava ? [`  if ( floorLeft * weight <= ${glsl(FLOOR_MATERIAL.faint)} ) continue;`] : []),
    ...(tiled ? [`  ${layer}`, `  share += floorRelief * ${glsl(GROUND_EDGE.grain)} * 4.0 * share * ( 1.0 - share );`] : []),
    `  ${cover}`,
    ...(lava ? ['  if ( lava.x > 0.0 ) lavaCrust = max( lavaCrust, weight * lavaBare );', '  else lavaBare *= 1.0 - cover;'] : []),
    '  float shown = floorLeft * cover;',
    `  if ( shown <= ${glsl(FLOOR_MATERIAL.faint)} ) continue;`,
    ...(tiled ? [] : [`  ${layer}`]),
    ...laid(name, 'shown').map((line: string): string => `  ${line}`),
    '  floorLeft -= shown;',
    '}',
  ].join('\n');
}

function laid(name: string, share: string): readonly string[] {
  return [
    `floorAlbedo += ${name}.albedo * ${share};`,
    `floorRough += ${name}.rough * ${share};`,
    `floorAo += ${name}.ao * ${share};`,
    `floorWater += ${name}.water * ${share};`,
    `floorNormal += ${name}.normal * ${share};`,
    `floorGlow += ${name}.glow * ${share};`,
  ];
}

function baseMix(): readonly string[] {
  return [
    `if ( floorLeft > ${glsl(FLOOR_MATERIAL.faint)} ) {`,
    '  FloorLayer floorBase = floorLayer( vFloorSolid, 1.0, 0.0 );',
    ...laid('floorBase', 'floorLeft').map((line: string): string => `  ${line}`),
    '} else {',
    '  float floorWhole = 1.0 / ( 1.0 - floorLeft );',
    '  floorAlbedo *= floorWhole;',
    '  floorRough *= floorWhole;',
    '  floorAo *= floorWhole;',
    '  floorWater *= floorWhole;',
    '  floorGlow *= floorWhole;',
    '}',
  ];
}

export function floorSpanBody(): readonly string[] {
  return [
    'vec2 floorAcross = dFdx( vGroundXZ );',
    'vec2 floorDown = dFdy( vGroundXZ );',
    `floorSpan = 0.5 * log2( max( max( abs( floorAcross.x * floorDown.y - floorAcross.y * floorDown.x ), max( dot( floorAcross, floorAcross ), dot( floorDown, floorDown ) ) * ${glsl(FLOOR_SIZE.stretch)} ), ${FLOOR_SIZE.least.toFixed(10)} ) );`,
  ];
}

export function floorHead(layout: FloorLayout, parts: WetGroundParts): string {
  const w = WET_GROUND;
  const wet: string = glsl(clampedWet(layout.wet));
  const most: number = FLOOR_STACK.most;
  const slots: number = FLOOR_STACK.slots;
  const lava: boolean = hasLava(layout);
  const glows: string = layout.layers
    .map((layer: FloorLayerLook, index: number): string => {
      const glow: SurfaceGlow | null = tinted(layer);
      return glow === null ? '' : glowLayerFunction(index, glow);
    })
    .join('\n');
  return [
    parts.head,
    'uniform mediump sampler2DArray uFloorColour;',
    'uniform mediump sampler2DArray uFloorDetail;',
    `uniform vec4 uLayerLook[ ${most} ];`,
    `uniform vec4 uLayerMap[ ${most} ];`,
    `uniform float uFringeLayer[ ${slots} ];`,
    `uniform float uBlendLayer[ ${slots} ];`,
    `uniform float uFringeOrder[ ${slots} ];`,
    `uniform float uBlendOrder[ ${slots} ];`,
    'uniform float uGlowTime;',
    'varying float vFloorSolid;',
    'varying float vFloorShade;',
    'varying vec4 vFringeLow;',
    'varying vec4 vFringeHigh;',
    'varying vec4 vBlendLow;',
    'varying vec4 vBlendHigh;',
    'float groundBreak;',
    'float groundPuddle;',
    'float groundWobble;',
    'float floorSpan;',
    ...(layout.tiled ? ['float floorRelief;'] : []),
    'vec4 floorMap( vec2 uv, float id, float level ) { return textureLod( uFloorColour, vec3( uv, id ), level ); }',
    'vec4 floorDetail( vec2 uv, float id, float level ) { return textureLod( uFloorDetail, vec3( uv, id ), level ); }',
    GLOW_HELPERS,
    ...(lava ? [`uniform vec2 uLayerLava[ ${most} ];`, lavaHelpers(renderBudget().name)] : []),
    ...(hasStill(layout) ? stillHead() : []),
    glows,
    'struct FloorLayer { vec3 albedo; float rough; float ao; vec3 normal; vec3 glow; vec2 water; };',
    'FloorLayer floorLayer( float id, float share, float cut ) {',
    '  int layer = int( id + 0.5 );',
    '  vec4 look = uLayerLook[ layer ];',
    '  vec4 lie = uLayerMap[ layer ];',
    '  vec2 layerUv = vGroundXZ * lie.x;',
    '  vec2 turnedUv = groundTurned( layerUv );',
    '  float level = floorSpan + lie.z;',
    `  float turnedLevel = level + ${glsl(Math.log2(w.breakStretch))};`,
    '  vec4 texel = mix( floorMap( layerUv, id, level ), floorMap( turnedUv, id, turnedLevel ), groundBreak );',
    `  vec4 mean = floorMap( layerUv, id, level + ${glsl(w.crackBlur)} );`,
    ...(layout.tiled ? ['  floorRelief = clamp( dot( texel.rgb - mean.rgb, vec3( 3.0 ) ), -1.0, 1.0 );'] : []),
    `  float crack = ( 1.0 - smoothstep( ${glsl(w.crackFrom)}, ${glsl(w.crackTo)}, dot( texel.rgb, vec3( ${glsl(FLOOR_MATERIAL.greyWeight)} ) ) / max( dot( mean.rgb, vec3( ${glsl(FLOOR_MATERIAL.greyWeight)} ) ), ${glsl(FLOOR_MATERIAL.greyLeast)} ) ) ) * ${wet};`,
    `  vec3 albedo = look.rgb * texel.rgb * mix( 1.0, ${glsl(w.crackDarken)}, crack ) * mix( 1.0, ${glsl(w.puddleDarken)}, groundPuddle );`,
    '  float rough = look.a * groundWobble;',
    `  rough = mix( rough, rough * ${glsl(w.crackGloss)}, crack );`,
    `  rough = mix( rough, ${glsl(w.puddleGloss)}, groundPuddle );`,
    '  vec4 plain = floorDetail( layerUv, id, level );',
    '  vec4 detail = mix( plain, floorDetail( turnedUv, id, turnedLevel ), groundBreak );',
    '  vec2 tilt = detail.rg * 2.0 - 1.0;',
    `  rough *= mix( 1.0, detail.a, ${glsl(RAIN_COAT.textureRough)} * ${wet} );`,
    '  vec3 normal = vec3( tilt * lie.y, sqrt( max( 0.0, 1.0 - dot( tilt, tilt ) ) ) );',
    '  vec3 glow = vec3( 0.0 );',
    glowDispatch(layout),
    '  return FloorLayer( albedo, rough, detail.b, normal, glow, vec2( lie.w, crack ) );',
    '}',
  ].join('\n');
}

function lavaStart(): readonly string[] {
  return [
    lavaSight(),
    ...SLOT_LANES.map((lane: string): string => `vec4 ${lane}X = dFdx( ${lane} );\nvec4 ${lane}Y = dFdy( ${lane} );`),
    'vec2 lavaGround = uLayerLava[ int( vFloorSolid + 0.5 ) ];',
    `bool lavaFlooded = lavaGround.x > ${glsl((LAVA_KIND.vein + LAVA_KIND.pool) / 2)};`,
    'float lavaCrust = 0.0;',
    'float lavaBare = 1.0;',
    `vec3 lavaPool = lavaFlooded ? vec3( ( 1.0 - floorCut ) * ${glsl(LAVA.poolReach)}, lavaGround.y, 1.0 ) : vec3( ${glsl(LAVA.dry)}, 0.0, 0.0 );`,
    'vec2 lavaRise = vec2( 0.0 );',
  ];
}

export function floorBody(layout: FloorLayout): string {
  const w = WET_GROUND;
  const e = GROUND_EDGE;
  const wet: string = glsl(clampedWet(layout.wet));
  const lava: boolean = hasLava(layout);
  const skipBare: boolean = !lava && !hasStill(layout);
  return [
    `groundBreak = smoothstep( 0.5 - ${glsl(w.breakSharpness)}, 0.5 + ${glsl(w.breakSharpness)}, groundFbm( vGroundXZ * ${glsl(w.breakScale)} ) );`,
    `groundPuddle = smoothstep( ${glsl(w.puddleFrom)}, ${glsl(w.puddleTo)}, groundFbm( vGroundXZ * ${glsl(w.puddleScale)} + 41.3 ) ) * ${wet};`,
    `groundWobble = 1.0 + ( groundNoise( vGroundXZ * ${glsl(w.roughScale)} + 7.7 ) - 0.5 ) * ${glsl(w.roughSpread * 2)};`,
    ...floorSpanBody(),
    'float floorLeft = 1.0;',
    'vec3 floorAlbedo = vec3( 0.0 );',
    'float floorRough = 0.0;',
    'float floorAo = 0.0;',
    'vec2 floorWater = vec2( 0.0 );',
    'vec3 floorNormal = vec3( 0.0 );',
    'vec3 floorGlow = vec3( 0.0 );',
    ...(skipBare ? [`if ( any( greaterThan( max( max( vBlendLow, vBlendHigh ), max( vFringeLow, vFringeHigh ) ), vec4( ${glsl(FLOOR_MATERIAL.least)} ) ) ) ) {`] : []),
    `float floorCut = mix( ${glsl(e.low)}, ${glsl(e.high)}, groundFbm( vGroundXZ * ${glsl(e.scale)} + 3.7 ) );`,
    ...(lava ? lavaStart() : []),
    slotMix({ name: 'floorBlend', count: layout.blendOrder.length, low: 'vBlendLow', high: 'vBlendHigh', layers: 'uBlendLayer', order: 'uBlendOrder', tiled: layout.tiled, lava }),
    slotMix({ name: 'floorFringe', count: layout.fringeOrder.length, low: 'vFringeLow', high: 'vFringeHigh', layers: 'uFringeLayer', order: 'uFringeOrder', tiled: layout.tiled, lava }),
    ...(skipBare ? ['}'] : []),
    ...baseMix(),
    ...(lava ? ['if ( lavaGround.x > 0.0 && ! lavaFlooded ) lavaCrust = max( lavaCrust, lavaBare );', 'lavaPass( vGroundXZ, lavaSightline, lavaStepX, lavaStepY, lavaCrust, vec2( lavaPool.x, lavaPool.y / max( lavaPool.z, 0.001 ) ), lavaRise, floorAlbedo, floorRough, floorNormal, floorGlow );'] : []),
    ...(hasStill(layout) ? stillBody(stillLayers(layout)) : []),
    'diffuseColor.rgb *= floorAlbedo * vFloorShade;',
  ].join('\n');
}

const VERTEX_HEAD: string = [
  'attribute float floorSolid;',
  'attribute float floorShade;',
  'attribute vec4 floorFringeLow;',
  'attribute vec4 floorFringeHigh;',
  'attribute vec4 floorBlendLow;',
  'attribute vec4 floorBlendHigh;',
  'varying vec2 vGroundXZ;',
  'varying float vFloorSolid;',
  'varying float vFloorShade;',
  'varying vec4 vFringeLow;',
  'varying vec4 vFringeHigh;',
  'varying vec4 vBlendLow;',
  'varying vec4 vBlendHigh;',
].join('\n');

const VERTEX_BODY: string = [
  'vGroundXZ = uv;',
  'vFloorSolid = floorSolid;',
  'vFloorShade = floorShade;',
  'vFringeLow = floorFringeLow;',
  'vFringeHigh = floorFringeHigh;',
  'vBlendLow = floorBlendLow;',
  'vBlendHigh = floorBlendHigh;',
].join('\n');

export function floorProgramKey(layout: FloorLayout): string {
  const glows: string = layout.layers.map((layer: FloorLayerLook, index: number): string => (layer.glow === null ? '' : `${index}${glowKey(layer.glow)}`)).join('');
  return `storm-floor-${layout.tiled ? 'tiled-' : ''}${clampedWet(layout.wet)}-${layout.fringeOrder.length}-${layout.blendOrder.length}-${glows}${hasLava(layout) ? `-lava-${renderBudget().name}` : ''}${stillKey(stillLayers(layout))}`;
}

function padded(values: readonly number[], length: number): number[] {
  return Array.from({ length }, (_: unknown, at: number): number => values[at] ?? 0);
}

export function patchFloorShader(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>, layout: FloorLayout): void {
  const parts: WetGroundParts = wetGroundFragment(layout.wet);
  const still: boolean = hasStill(layout);
  shader.vertexShader = shader.vertexShader.replace('void main() {', `${VERTEX_HEAD}\nvoid main() {`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${HERO_GLINT_HEAD}\n${floorHead(layout, parts)}\nvoid main() {`)
    .replace('#include <map_fragment>', floorBody(layout))
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = floorRough;')
    .replace('#include <normal_fragment_maps>', `normal = normalize( tbn * floorNormal );\n${parts.normalAfter}${still ? `\n${stillNormal()}` : ''}`)
    .replace('#include <lights_fragment_begin>', nearLampsOnly(still ? calmGlints(ShaderChunk.lights_fragment_begin, stillHeroGlint()) : calmGlints()))
    .replace('#include <aomap_fragment>', ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r', 'floorAo'))
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += floorGlow;')
    .replace(STILL_ANCHOR, still ? stillShine() : STILL_ANCHOR);
}

function lavaLayer(layer: FloorLayerLook | undefined): Vector2 {
  const glow: SurfaceGlow | null = layer?.glow ?? null;
  return glow === null ? new Vector2() : new Vector2(lavaKind(glow.lit), glow.cover);
}

function layerLook(layer: FloorLayerLook | undefined): Vector4 {
  const { r, g, b }: Color = new Color(layer?.tint ?? '#ffffff').multiplyScalar(layer?.shade ?? 1);
  return new Vector4(r, g, b, layer?.roughness ?? 0);
}

function layerMap(layer: FloorLayerLook | undefined, size: number): Vector4 {
  return layer === undefined ? new Vector4() : new Vector4(layer.scale, layer.normalScale, Math.log2(layer.scale * size), layer.sheet === true ? 1 : 0);
}

export function createFloorMaterial(layout: FloorLayout): FloorMaterial {
  const colour: IUniform<Texture | null> = { value: null };
  const detail: IUniform<Texture | null> = { value: null };
  const most: number = FLOOR_STACK.most;
  const mapFor = (size: number): Vector4[] => Array.from({ length: most }, (_: unknown, at: number): Vector4 => layerMap(layout.layers[at], size));
  const map: IUniform<Vector4[]> = { value: mapFor(1) };
  const uniforms: Record<string, IUniform> = {
    uFloorColour: colour,
    uFloorDetail: detail,
    uLayerLook: { value: Array.from({ length: most }, (_: unknown, at: number): Vector4 => layerLook(layout.layers[at])) },
    uLayerMap: map,
    uFringeLayer: { value: padded(layout.fringes, FLOOR_STACK.slots) },
    uBlendLayer: { value: padded(layout.blends, FLOOR_STACK.slots) },
    uFringeOrder: { value: padded(layout.fringeOrder, FLOOR_STACK.slots) },
    uBlendOrder: { value: padded(layout.blendOrder, FLOOR_STACK.slots) },
    uGlowTime: GLOW_CLOCK,
    ...HERO_GLINT_UNIFORMS,
    ...(hasLava(layout) ? { uLayerLava: { value: Array.from({ length: most }, (_: unknown, at: number): Vector2 => lavaLayer(layout.layers[at])) }, ...lavaUniforms() } : {}),
    ...(hasStill(layout) ? STILL_UNIFORMS : {}),
  };
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name: 'floor:layered', color: 0xffffff, roughness: 1, metalness: 0, normalMap: FLAT_NORMAL, aoMap: FULL_LIGHT, aoMapIntensity: FLOOR_MATERIAL.occlusion });
  const key: string = floorProgramKey(layout);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, uniforms);
    patchFloorShader(shader, layout);
    if (!layout.tiled) {
      patchLandscape(shader, false);
      if (hasStill(layout)) layOverLandscape(shader);
    }
    if (!hasLava(layout)) patchRainShader(shader, hasStill(layout) ? 'lake' : 'layers', clampedWet(layout.wet), GLOW_CLOCK);
  };
  material.customProgramCacheKey = (): string => key;
  patchZoneBounceMaterial(material);
  patchZoneLightMaterial(material);
  withoutMetal(material);
  return {
    material,
    useArrays(colourArray: Texture, detailArray: Texture, size: number): void {
      colour.value = colourArray;
      detail.value = detailArray;
      map.value = mapFor(size);
    },
  };
}
