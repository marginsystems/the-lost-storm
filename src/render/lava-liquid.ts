import type { IUniform, Texture } from 'three';
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4 } from 'three';
import type { GlowLit, SurfaceGlow } from '../../sim/content/types.ts';
import type { QualityName } from '../mobile/quality.ts';
import { glsl } from './glsl.ts';
import { foldAt, LAVA_DETAIL, lavaDetail } from './lava-detail.ts';
import type { LavaDetail } from './lava-detail.ts';
import { LAVA_FIELD, lavaField } from './lava-field.ts';
import type { LavaField } from './lava-field.ts';

export const LAVA_KIND = { none: 0, vein: 1, pool: 2 } as const;

export const LAVA = {
  poolReach: 1.3,
  poolCut: 0.235,
  dry: -9,
  leastCrust: 0.01,
  spill: 0.95,
  join: 0.3,
  veinHeat: 0.5,
  veinTemper: 0.7,
  veinDepth: 0.2,
  poolDepth: 0.26,
  chipMetres: 1.1,
  chip: 0.16,
  probe: 0.07,
  bankMetres: 6.5,
  bankReach: 0.8,
  bankWall: 0.13,
  bankLean: 0.6,
  lip: 0.13,
  lipBevel: 1.1,
  lipDark: 0.5,
  scorchReach: 0.4,
  scorch: 0.72,
  spillReach: 0.6,
  spillLift: 0.6,
  spillAmbient: 0.22,
  spillStrength: 1.1,
  wallDark: 0.55,
  wallLift: 0.4,
  wallStrength: 0.8,
  wallLeast: 0.12,
  metres: 2.7,
  raftMetres: 7.4,
  raftDriftX: 0.05,
  raftDriftZ: 0.08,
  speed: 0.3,
  period: 5.2,
  second: 0.37,
  breathMetres: 9.5,
  breathDrift: 0.012,
  breath: 0.9,
  bankCool: 0.3,
  midHeat: 0.62,
  leastCrack: -0.12,
  mostCrack: 0.36,
  crackFrom: 0.08,
  crackTo: 0.95,
  streamFrom: -0.7,
  streamTo: 0.4,
  streamCold: 0.3,
  streamHot: 1.5,
  fineCrack: 0.3,
  crackSoft: 0.1,
  bareFrom: 0.46,
  bareTo: 0.98,
  collar: 0.1,
  fold: 0.34,
  meltFold: 0.2,
  crustRough: 0.6,
  meltRough: 0.3,
  crustRgb: [0.023, 0.019, 0.018],
  meltRgb: [0.06, 0.014, 0.005],
  bankRgb: [0.052, 0.043, 0.038],
  underRgb: [0.07, 0.006, 0.001],
  deepRgb: [0.36, 0.024, 0.003],
  midRgb: [0.86, 0.105, 0.006],
  hotRgb: [1.7, 0.47, 0.035],
  spillRgb: [2.2, 0.66, 0.14],
} as const;

export const LAVA_STEPS = {
  most: 6,
  life: 1.7,
  rise: 0.09,
  hold: 0.3,
  reach: 0.46,
  core: 0.06,
  ragged: 0.34,
  open: 0.85,
  waveSpeed: 0.62,
  waveCount: 15,
  waveTight: 5.5,
  waveSlope: 0.55,
} as const;

interface LavaTier {
  readonly probes: boolean;
  readonly phases: boolean;
  readonly rafts: boolean;
}

export const LAVA_TIERS: Readonly<Record<QualityName, LavaTier>> = {
  desktop: { probes: true, phases: true, rafts: true },
  mobile: { probes: false, phases: false, rafts: false },
};

export interface LavaUniforms {
  readonly uLavaField: IUniform<Texture>;
  readonly uLavaDetail: IUniform<Texture>;
  readonly uLavaSteps: IUniform<Vector4[]>;
}

const KIND_OF: Readonly<Record<GlowLit, number>> = { tint: LAVA_KIND.none, vein: LAVA_KIND.vein, pool: LAVA_KIND.pool };

export function lavaKind(lit: GlowLit): number {
  return KIND_OF[lit];
}

export function isLava(glow: SurfaceGlow | null): boolean {
  return glow !== null && lavaKind(glow.lit) !== LAVA_KIND.none;
}

export function shoreReach(x: number, z: number, detail: LavaDetail = lavaDetail()): number {
  return (foldAt(detail, x, z, LAVA.bankMetres) - 0.5) * LAVA.bankReach;
}

export const LAVA_STEP_SLOTS: Vector4[] = Array.from({ length: LAVA_STEPS.most }, (): Vector4 => new Vector4());

const ring: { next: number } = { next: 0 };

export function pressLava(x: number, z: number, time: number, strength: number): void {
  LAVA_STEP_SLOTS[ring.next]?.set(x, z, time, strength);
  ring.next = (ring.next + 1) % LAVA_STEP_SLOTS.length;
}

export function fieldTexture(field: LavaField): DataTexture {
  const texture: DataTexture = new DataTexture(Uint16Array.from(field.values, (value: number): number => DataUtils.toHalfFloat(value)), field.size, field.size, RGBAFormat, HalfFloatType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function detailTexture(detail: LavaDetail): DataTexture {
  const texture: DataTexture = new DataTexture(detail.pixels, detail.size, detail.size, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const made: { uniforms: LavaUniforms | null } = { uniforms: null };

export function lavaUniforms(): LavaUniforms {
  made.uniforms ??= { uLavaField: { value: fieldTexture(lavaField()) }, uLavaDetail: { value: detailTexture(lavaDetail()) }, uLavaSteps: { value: LAVA_STEP_SLOTS } };
  return made.uniforms;
}

function vec3(rgb: readonly [number, number, number]): string {
  return `vec3( ${glsl(rgb[0])}, ${glsl(rgb[1])}, ${glsl(rgb[2])} )`;
}

function fieldHelpers(): string {
  const f = LAVA_FIELD;
  const cos: string = glsl(Math.cos(f.turn));
  const sin: string = glsl(Math.sin(f.turn));
  return [
    `vec2 lavaTurned( vec2 at ) { return vec2( at.x * ${cos} - at.y * ${sin}, at.x * ${sin} + at.y * ${cos} ); }`,
    `vec2 lavaUnturned( vec2 at ) { return vec2( at.x * ${cos} + at.y * ${sin}, at.y * ${cos} - at.x * ${sin} ); }`,
    `vec4 lavaTap( vec2 at ) { return textureLod( uLavaField, lavaTurned( at ) / ${glsl(f.metres)}, 0.0 ); }`,
    `float lavaLevel( vec2 at ) { return ( textureLod( uLavaField, lavaTurned( at ) / ${glsl(f.metres * f.levelStretch)}, 0.0 ).a - 0.5 ) * ${glsl(f.levelSpan)}; }`,
    'float lavaJoin( float a, float b, float soft ) { float blend = max( soft - abs( a - b ), 0.0 ) / soft; return max( a, b ) + blend * blend * soft * 0.25; }',
    'vec2 lavaSlope( float acrossX, float acrossY, vec2 stepX, vec2 stepY ) {',
    '  float turned = stepX.x * stepY.y - stepX.y * stepY.x;',
    '  if ( abs( turned ) < 1e-9 ) return vec2( 0.0 );',
    '  return vec2( acrossX * stepY.y - acrossY * stepX.y, acrossY * stepX.x - acrossX * stepY.x ) / turned;',
    '}',
  ].join('\n');
}

function stepHelper(): string {
  const s = LAVA_STEPS;
  return [
    'vec3 lavaPressed( vec2 at, float grain ) {',
    '  vec3 found = vec3( 0.0 );',
    `  for ( int index = 0; index < ${LAVA_STEPS.most}; index ++ ) {`,
    '    vec4 pressed = uLavaSteps[ index ];',
    '    float age = uGlowTime - pressed.z;',
    `    if ( pressed.w <= 0.0 || age < 0.0 || age > ${glsl(s.life)} ) continue;`,
    '    vec2 away = at - pressed.xy;',
    `    float gap = length( away ) * ( 1.0 + grain * ${glsl(s.ragged)} );`,
    `    float held = smoothstep( 0.0, ${glsl(s.rise)}, age ) * ( 1.0 - smoothstep( ${glsl(s.hold)}, ${glsl(s.life)}, age ) ) * pressed.w;`,
    `    float front = gap - age * ${glsl(s.waveSpeed)};`,
    `    found.x += held * ( 1.0 - smoothstep( ${glsl(s.core)}, ${glsl(s.reach)}, gap ) );`,
    `    found.yz += away / max( length( away ), 0.02 ) * sin( front * ${glsl(s.waveCount)} ) * exp( -abs( front ) * ${glsl(s.waveTight)} ) * held * ${glsl(s.waveSlope)};`,
    '  }',
    '  return found;',
    '}',
  ].join('\n');
}

function meltHelper(tier: LavaTier): string {
  const l = LAVA;
  const drift: string = `vec2( ${glsl(l.raftDriftX)}, ${glsl(l.raftDriftZ)} ) * uGlowTime`;
  const sheet: readonly string[] = tier.phases
    ? [
        `  float cycle = uGlowTime / ${glsl(l.period)};`,
        '  float early = fract( cycle );',
        '  float late = fract( cycle + 0.5 );',
        `  vec2 carry = flow * ${glsl((l.speed * l.period) / l.metres)};`,
        `  vec4 sheet = mix( textureGrad( uLavaDetail, uv - carry * ( early - 0.5 ), stepX, stepY ), textureGrad( uLavaDetail, uv + ${glsl(l.second)} - carry * ( late - 0.5 ), stepX, stepY ), abs( early * 2.0 - 1.0 ) );`,
      ]
    : [`  vec4 sheet = textureGrad( uLavaDetail, uv - ${drift} / ${glsl(l.metres)}, stepX, stepY );`];
  return [
    'void lavaMelt( vec2 at, float inside, float stream, vec2 flow, float heat, float pooled, float grain, vec2 dx, vec2 dy, out vec3 albedo, out float rough, out vec3 normal, out vec3 glow ) {',
    `  vec2 uv = at / ${glsl(l.metres)};`,
    `  vec2 stepX = dx / ${glsl(l.metres)};`,
    `  vec2 stepY = dy / ${glsl(l.metres)};`,
    ...sheet,
    `  float breath = textureLod( uLavaDetail, at / ${glsl(l.breathMetres)} + uGlowTime * ${glsl(l.breathDrift)}, 3.0 ).b - 0.5;`,
    '  vec3 pressed = lavaPressed( at, grain );',
    '  float centre = smoothstep( 0.0, 0.45, inside );',
    `  float open = clamp( heat * mix( ${glsl(l.bankCool)}, ${glsl(l.midHeat)}, centre ) * mix( ${glsl(l.streamCold)}, ${glsl(l.streamHot)}, smoothstep( ${glsl(l.streamFrom)}, ${glsl(l.streamTo)}, stream + ( sheet.b - 0.5 ) * 0.4 ) ) + breath * ${glsl(l.breath)} + pressed.x * ${glsl(LAVA_STEPS.open)}, 0.0, 1.0 );`,
    `  float crack = mix( ${glsl(l.leastCrack)}, ${glsl(l.mostCrack)}, smoothstep( ${glsl(l.crackFrom)}, ${glsl(l.crackTo)}, open ) );`,
    `  float melt = 1.0 - smoothstep( crack - ${glsl(l.crackSoft)}, crack + ${glsl(l.crackSoft)}, sheet.a * ( 0.55 + 0.9 * sheet.b ) );`,
    ...(tier.rafts
      ? [
          `  vec4 raft = textureGrad( uLavaDetail, ( at - ${drift} + flow * 0.4 ) / ${glsl(l.raftMetres)}, dx / ${glsl(l.raftMetres)}, dy / ${glsl(l.raftMetres)} );`,
          `  float seam = 1.0 - smoothstep( crack - ${glsl(l.crackSoft)}, crack + ${glsl(l.crackSoft)}, raft.a * ( 0.6 + 0.8 * raft.b ) + ( sheet.b - 0.5 ) * 0.16 );`,
          `  float hair = 1.0 - smoothstep( 0.0, max( crack, 0.0 ) * ${glsl(l.fineCrack)} + 0.02, sheet.a );`,
          '  melt = max( seam, hair * open * 0.8 );',
        ]
      : []),
    `  melt = max( melt, smoothstep( ${glsl(l.bareFrom)}, ${glsl(l.bareTo)}, open + ( sheet.b - 0.5 ) * 0.5 ) );`,
    `  float collar = smoothstep( 0.0, ${glsl(l.collar)}, inside + grain * 0.06 );`,
    '  melt *= collar;',
    `  float temper = clamp( melt * ( 0.4 * open + 0.95 * sheet.b * sheet.b + 0.06 ) * mix( 0.7, 1.0, centre ) * mix( ${glsl(l.veinTemper)}, 1.0, pooled ) + pressed.x * melt * 0.45, 0.0, 1.0 );`,
    `  vec3 ramp = mix( mix( ${vec3(l.deepRgb)}, ${vec3(l.midRgb)}, smoothstep( 0.12, 0.62, temper ) ), ${vec3(l.hotRgb)}, smoothstep( 0.55, 1.0, temper ) );`,
    `  glow = ramp * smoothstep( 0.0, 0.3, melt ) * ( 0.3 + 0.95 * sheet.b ) + ${vec3(l.underRgb)} * open * collar * ( 1.0 - melt );`,
    `  albedo = mix( ${vec3(l.crustRgb)} * ( 0.55 + 0.95 * sheet.b ), ${vec3(l.meltRgb)}, melt );`,
    `  rough = mix( ${glsl(l.crustRough)}, ${glsl(l.meltRough)}, melt );`,
    `  vec2 bend = ( sheet.rg * 2.0 - 1.0 ) * ${glsl(LAVA_DETAIL.slopeMost / l.metres)} * mix( ${glsl(l.fold)}, ${glsl(l.meltFold)}, melt ) + pressed.yz;`,
    '  normal = normalize( vec3( -bend, 1.0 ) );',
    '}',
  ].join('\n');
}

function passHelper(tier: LavaTier): string {
  const l = LAVA;
  const probe: string = glsl(l.probe);
  return [
    'void lavaPass( vec2 at, vec2 sight, vec2 dx, vec2 dy, float crust, vec2 pool, vec2 poolRise, inout vec3 albedo, inout float rough, inout vec3 normal, inout vec3 glow ) {',
    `  if ( crust < ${glsl(l.leastCrust)} && pool.x < ${glsl(-l.spill - l.bankReach / 2)} ) return;`,
    '  vec4 here = lavaTap( at );',
    '  float bare = 1.0 - crust;',
    '  float barer = bare * bare * bare;',
    `  float level = lavaLevel( at ) - bare * ${glsl(LAVA_FIELD.crustPinch)} - barer * barer * ${glsl(LAVA_FIELD.crustClose)};`,
    `  float vein = crust < ${glsl(l.leastCrust)} ? ${glsl(l.dry)} : here.r + level;`,
    `  if ( max( vein, pool.x + ${glsl(l.bankReach / 2)} ) < ${glsl(-l.spill)} ) return;`,
    `  float grain = textureGrad( uLavaDetail, at / ${glsl(l.chipMetres)}, dx / ${glsl(l.chipMetres)}, dy / ${glsl(l.chipMetres)} ).b - 0.5;`,
    `  vec2 bankX = dx / ${glsl(l.bankMetres)};`,
    `  vec2 bankY = dy / ${glsl(l.bankMetres)};`,
    `  vec4 bank = textureGrad( uLavaDetail, at / ${glsl(l.bankMetres)}, bankX, bankY );`,
    `  float shore = pool.x + ( bank.b - 0.5 ) * ${glsl(l.bankReach)};`,
    `  float edge = lavaJoin( vein, shore, ${glsl(l.join)} ) + grain * ${glsl(l.chip)};`,
    '  float pooled = smoothstep( -0.3, 0.3, shore - vein );',
    `  vec2 lean = poolRise * ${glsl(l.bankLean)} + ( bank.rg * 2.0 - 1.0 ) * ${glsl((LAVA_DETAIL.slopeMost * l.bankReach) / l.bankMetres)};`,
    `  float heat = mix( ${glsl(l.veinHeat)}, pool.y, pooled );`,
    `  float depth = mix( ${glsl(l.veinDepth)}, ${glsl(l.poolDepth)}, pooled );`,
    ...(tier.probes
      ? [`  vec2 rise = mix( vec2( lavaTap( at + vec2( ${probe}, 0.0 ) ).r - here.r, lavaTap( at + vec2( 0.0, ${probe} ) ).r - here.r ) / ${probe}, lean, pooled );`]
      : ['  vec2 rise = mix( sight, lean, pooled );']),
    '  vec2 inward = rise / max( length( rise ), 0.05 );',
    '  float pixel = max( length( dx ), length( dy ) );',
    '  vec3 rock = albedo;',
    `  float lip = smoothstep( ${glsl(-l.lip)}, 0.0, edge );`,
    `  float shine = exp( min( edge, 0.0 ) / ${glsl(l.spillReach)} ) * ( 1.0 - smoothstep( ${glsl(l.spill * 0.6)}, ${glsl(l.spill)}, -edge ) );`,
    `  albedo *= mix( 1.0, ${glsl(l.scorch)}, exp( min( edge, 0.0 ) / ${glsl(l.scorchReach)} ) ) * mix( 1.0, ${glsl(l.lipDark)}, lip );`,
    `  normal = normalize( normal + vec3( inward * lip * ${glsl(l.lipBevel)}, 0.0 ) );`,
    `  float facing = max( dot( normal, normalize( vec3( inward, ${glsl(l.spillLift)} ) ) ), 0.0 );`,
    `  glow += rock * ${vec3(l.spillRgb)} * shine * ( ${glsl(l.spillAmbient)} + facing * facing ) * heat * ${glsl(l.spillStrength)};`,
    '  if ( edge < - pixel ) return;',
    '  vec2 under = at + sight * depth;',
    '  vec4 below = lavaTap( under );',
    `  float shoreBelow = pool.x + ( textureGrad( uLavaDetail, under / ${glsl(l.bankMetres)}, bankX, bankY ).b - 0.5 ) * ${glsl(l.bankReach)} - ${glsl(l.bankWall)};`,
    `  float floorEdge = lavaJoin( vein <= ${glsl(l.dry)} ? vein : below.r + level, shoreBelow, ${glsl(l.join)} ) + grain * ${glsl(l.chip)};`,
    '  float sunk = smoothstep( - pixel, pixel, edge );',
    '  float wet = smoothstep( - pixel, pixel, floorEdge );',
    '  float down = clamp( max( edge, 0.0 ) / max( edge - floorEdge, 0.001 ), 0.0, 1.0 );',
    `  vec3 cliff = rock * ${glsl(l.wallDark)};`,
    `  vec3 pitAlbedo = cliff;`,
    '  float pitRough = 0.95;',
    `  vec3 pitNormal = normalize( vec3( inward + grain * 0.8, ${glsl(l.wallLift)} ) );`,
    `  vec3 pitGlow = rock * ${vec3(l.spillRgb)} * ( ${glsl(l.wallLeast)} + down * down ) * heat * ${glsl(l.wallStrength)};`,
    '  if ( wet > 0.0 ) {',
    '    vec3 meltAlbedo;',
    '    float meltRough;',
    '    vec3 meltNormal;',
    '    vec3 meltGlow;',
    '    lavaMelt( under, max( floorEdge, 0.0 ), below.r + lavaLevel( under ), lavaUnturned( below.gb ), heat, pooled, grain, dx, dy, meltAlbedo, meltRough, meltNormal, meltGlow );',
    '    pitAlbedo = mix( pitAlbedo, meltAlbedo, wet );',
    '    pitRough = mix( pitRough, meltRough, wet );',
    '    pitNormal = mix( pitNormal, meltNormal, wet );',
    '    pitGlow = mix( pitGlow, meltGlow, wet );',
    '  }',
    '  albedo = mix( albedo, pitAlbedo, sunk );',
    '  rough = mix( rough, pitRough, sunk );',
    '  normal = normalize( mix( normal, pitNormal, sunk ) );',
    '  glow = mix( glow, pitGlow, sunk );',
    '}',
  ].join('\n');
}

export function lavaHelpers(quality: QualityName): string {
  const tier: LavaTier = LAVA_TIERS[quality];
  return [
    'uniform sampler2D uLavaField;',
    'uniform sampler2D uLavaDetail;',
    `uniform vec4 uLavaSteps[ ${LAVA_STEPS.most} ];`,
    fieldHelpers(),
    stepHelper(),
    meltHelper(tier),
    passHelper(tier),
  ].join('\n');
}

export function lavaSight(): string {
  return 'vec3 lavaEye = inverseTransformDirection( normalize( vViewPosition ), viewMatrix );\nvec2 lavaSightline = - lavaEye.xz / max( lavaEye.y, 0.3 );\nvec2 lavaStepX = dFdx( vGroundXZ );\nvec2 lavaStepY = dFdy( vGroundXZ );';
}

export function lavaPatchFragment(glow: SurfaceGlow): string {
  const vein: boolean = lavaKind(glow.lit) === LAVA_KIND.vein;
  const pool: string = vein ? `vec2( ${glsl(LAVA.dry)}, 0.0 )` : `vec2( ( groundShare - groundCut ) * ${glsl(LAVA.poolReach)}, ${glsl(glow.cover)} )`;
  return [
    '#ifdef USE_NORMALMAP_TANGENTSPACE',
    lavaSight(),
    'vec2 lavaRise = vec2( 0.0 );',
    ...(vein ? [] : [`diffuseColor.rgb = ${vec3(LAVA.bankRgb)} * ( 0.6 + 0.8 * dot( diffuseColor.rgb, vec3( 0.3333 ) ) );`]),
    '#ifdef USE_COLOR_ALPHA',
    `  lavaRise = lavaSlope( dFdx( vColor.a ), dFdy( vColor.a ), lavaStepX, lavaStepY ) * ${glsl(LAVA.poolReach)};`,
    '#endif',
    'vec3 lavaNormal = normalize( transpose( tbn ) * normal );',
    'vec3 lavaGlow = vec3( 0.0 );',
    `lavaPass( vGroundXZ, lavaSightline, lavaStepX, lavaStepY, ${vein ? 'groundShare' : '0.0'}, ${pool}, lavaRise, diffuseColor.rgb, roughnessFactor, lavaNormal, lavaGlow );`,
    'normal = normalize( tbn * lavaNormal );',
    'totalEmissiveRadiance += lavaGlow;',
    '#endif',
  ].join('\n');
}
