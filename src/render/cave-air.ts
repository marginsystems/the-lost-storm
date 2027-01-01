import looks from '../../data/cave-air.json' with { type: 'json' };
import type { IUniform } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import type { CaveAirLook } from '../../sim/content/cave-air.ts';
import { readCaveAir } from '../../sim/content/cave-air.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { glsl } from './glsl.ts';
import { skipRainMirror } from './rain-mirror.ts';
import { LIFT_SAMPLER, LIFT_UNIFORMS } from './terrain-lift.ts';
import { ZONE_LIGHT_UNIFORMS } from './zone-light-bake.ts';

interface CaveAirTuning {
  readonly pointScale: number;
  readonly span: number;
  readonly splash: number;
  readonly phoneShare: number;
  readonly ceiling: number;
  readonly gravity: number;
  readonly leastWait: number;
  readonly waitRange: number;
  readonly splashTime: number;
  readonly splashUp: number;
  readonly splashOut: number;
  readonly dripSize: number;
  readonly splashSize: number;
  readonly dripGlow: number;
  readonly splashGlow: number;
  readonly streak: number;
  readonly moteHeight: number;
  readonly moteDrift: number;
  readonly moteSway: number;
  readonly moteSize: number;
  readonly moteGlow: number;
  readonly edgeFade: number;
  readonly moteDark: number;
  readonly dripDark: number;
  readonly fireGain: number;
  readonly fireMost: number;
  readonly poolCeiling: number;
  readonly dripAppear: number;
  readonly splashTurn: number;
  readonly splashSpread: number;
  readonly splashLeast: number;
  readonly splashFloor: number;
  readonly moteLeastRise: number;
  readonly moteSwayX: number;
  readonly moteSwayZ: number;
  readonly motePhase: number;
  readonly moteFloor: number;
  readonly moteLeastSize: number;
  readonly moteSizeRange: number;
  readonly moteAppear: number;
  readonly moteVanish: number;
  readonly moteSteady: number;
  readonly moteTwinkle: number;
  readonly dropBody: number;
}

export const CAVE_AIR: CaveAirTuning = {
  pointScale: 520,
  span: 36,
  splash: 6,
  phoneShare: 0.5,
  ceiling: 7.5,
  gravity: 9.8,
  leastWait: 1.9,
  waitRange: 4.6,
  splashTime: 0.42,
  splashUp: 1.7,
  splashOut: 0.75,
  dripSize: 0.62,
  splashSize: 0.075,
  dripGlow: 0.85,
  splashGlow: 1.5,
  streak: 15,
  moteHeight: 3.6,
  moteDrift: 0.16,
  moteSway: 0.6,
  moteSize: 0.055,
  moteGlow: 0.62,
  edgeFade: 0.3,
  moteDark: 0.14,
  dripDark: 0.5,
  fireGain: 1.1,
  fireMost: 1.6,
  poolCeiling: 0.9,
  dripAppear: 0.5,
  splashTurn: Math.PI * 2,
  splashSpread: 7.31,
  splashLeast: 0.55,
  splashFloor: 0.02,
  moteLeastRise: 0.4,
  moteSwayX: 0.31,
  moteSwayZ: 0.23,
  motePhase: 40,
  moteFloor: 0.2,
  moteLeastSize: 0.6,
  moteSizeRange: 0.9,
  moteAppear: 0.2,
  moteVanish: 0.7,
  moteSteady: 0.1,
  moteTwinkle: 0.9,
  dropBody: 0.1,
};

const KIND = { drip: 0, splash: 1, mote: 2 } as const;
const HASH = { turn: 0.61803, x: 12.9898, y: 78.233, scale: 43758.5453 } as const;

const LOOKS: ReadonlyMap<string, CaveAirLook> = readCaveAir(looks);

export interface CaveAir {
  readonly points: Points;
  update(time: number, x: number, z: number): void;
  setDensity(density: number): void;
  dispose(): void;
}

export function caveAirLook(zone: ZoneDef): CaveAirLook | null {
  return LOOKS.get(zone.id) ?? null;
}

function hash(index: number, salt: number): number {
  const value: number = Math.sin(index * HASH.x + salt * HASH.y) * HASH.scale;
  return value - Math.floor(value);
}

function seedOf(index: number, salt: number): readonly number[] {
  return [hash(index, salt), hash(index, salt + 1), hash(index, salt + 2), hash(index, salt + 3)];
}

const VERTEX: string = [
  'attribute vec4 seed;',
  'attribute vec2 kind;',
  'uniform float uTime;',
  'uniform vec3 uFocus;',
  'uniform float uScale;',
  ...LIFT_SAMPLER,
  'uniform sampler2D uZoneLightMap;',
  'uniform vec4 uZoneLightArea;',
  'uniform vec4 uZoneLightGains;',
  'uniform float uZoneLightOn;',
  'varying vec3 vLit;',
  'varying float vAlpha;',
  'varying float vKind;',
  'vec3 fireAt( vec2 place ) {',
  '  vec2 tapAt = ( place - uZoneLightArea.xy ) * uZoneLightArea.zw;',
  '  if ( uZoneLightOn <= 0.0 || tapAt.x < 0.0 || tapAt.y < 0.0 || tapAt.x > 1.0 || tapAt.y > 1.0 ) return vec3( 0.0 );',
  '  vec3 tap = texture2D( uZoneLightMap, tapAt ).rgb;',
  `  vec3 code = min( tap * tap, vec3( ${glsl(CAVE_AIR.poolCeiling)} ) );`,
  `  return min( uZoneLightGains.w * code / ( 1.0 - code ) * ${glsl(CAVE_AIR.fireGain)}, vec3( ${glsl(CAVE_AIR.fireMost)} ) ) * uZoneLightOn;`,
  '}',
  `float wrapAround( float home, float focus ) { return focus + ( fract( ( home - focus ) / ${glsl(CAVE_AIR.span)} + 0.5 ) - 0.5 ) * ${glsl(CAVE_AIR.span)}; }`,
  'void main() {',
  '  vKind = kind.x;',
  `  vec2 home = vec2( wrapAround( seed.x * ${glsl(CAVE_AIR.span)}, uFocus.x ), wrapAround( seed.y * ${glsl(CAVE_AIR.span)}, uFocus.z ) );`,
  '  float ground = uFocus.y + ( uLiftOn > 0.0 ? liftOf( home ) : 0.0 );',
  `  float fallTime = ${glsl(Math.sqrt((2 * CAVE_AIR.ceiling) / CAVE_AIR.gravity))};`,
  `  float wait = ${glsl(CAVE_AIR.leastWait)} + seed.z * ${glsl(CAVE_AIR.waitRange)};`,
  '  float clock = mod( uTime + seed.w * wait, wait );',
  '  vec3 at = vec3( home.x, ground, home.y );',
  '  float size = 0.0;',
  '  vAlpha = 0.0;',
  `  if ( kind.x < ${glsl(KIND.drip + 0.5)} ) {`,
  `    at.y = ground + max( 0.0, ${glsl(CAVE_AIR.ceiling)} - 0.5 * ${glsl(CAVE_AIR.gravity)} * clock * clock );`,
  `    size = ${glsl(CAVE_AIR.dripSize)};`,
  `    vAlpha = clock < fallTime ? ${glsl(CAVE_AIR.dripGlow)} * smoothstep( 0.0, ${glsl(CAVE_AIR.dripAppear)}, clock ) : 0.0;`,
  `  } else if ( kind.x < ${glsl(KIND.splash + 0.5)} ) {`,
  '    float since = clock - fallTime;',
  `    float life = since / ${glsl(CAVE_AIR.splashTime)};`,
  `    float turn = ( kind.y + seed.w ) * ${glsl(CAVE_AIR.splashTurn)};`,
  `    float throwUp = mix( ${glsl(CAVE_AIR.splashLeast)}, 1.0, fract( kind.y * ${glsl(CAVE_AIR.splashSpread)} + seed.z ) );`,
  `    at.xz += vec2( cos( turn ), sin( turn ) ) * ${glsl(CAVE_AIR.splashOut)} * since * throwUp;`,
  `    at.y += max( ${glsl(CAVE_AIR.splashFloor)}, ${glsl(CAVE_AIR.splashUp)} * throwUp * since - 0.5 * ${glsl(CAVE_AIR.gravity)} * since * since );`,
  `    size = ${glsl(CAVE_AIR.splashSize)};`,
  `    vAlpha = since > 0.0 && life < 1.0 ? ${glsl(CAVE_AIR.splashGlow)} * ( 1.0 - life ) : 0.0;`,
  '  } else {',
  `    float rise = fract( seed.z + uTime * ${glsl(CAVE_AIR.moteDrift)} * ( ${glsl(CAVE_AIR.moteLeastRise)} + seed.w ) / ${glsl(CAVE_AIR.moteHeight)} );`,
  `    at.xz += vec2( sin( uTime * ${glsl(CAVE_AIR.moteSwayX)} + seed.w * ${glsl(CAVE_AIR.motePhase)} ), cos( uTime * ${glsl(CAVE_AIR.moteSwayZ)} + seed.z * ${glsl(CAVE_AIR.motePhase)} ) ) * ${glsl(CAVE_AIR.moteSway)};`,
  `    at.y += ${glsl(CAVE_AIR.moteFloor)} + rise * ${glsl(CAVE_AIR.moteHeight)};`,
  `    size = ${glsl(CAVE_AIR.moteSize)} * ( ${glsl(CAVE_AIR.moteLeastSize)} + seed.w * ${glsl(CAVE_AIR.moteSizeRange)} );`,
  `    vAlpha = ${glsl(CAVE_AIR.moteGlow)} * smoothstep( 0.0, ${glsl(CAVE_AIR.moteAppear)}, rise ) * ( 1.0 - smoothstep( ${glsl(CAVE_AIR.moteVanish)}, 1.0, rise ) ) * mix( ${glsl(CAVE_AIR.moteSteady)}, 1.0, 0.5 + 0.5 * sin( uTime * ${glsl(CAVE_AIR.moteTwinkle)} + seed.x * ${glsl(CAVE_AIR.motePhase)} ) );`,
  '  }',
  `  vec2 reach = abs( at.xz - uFocus.xz ) / ${glsl(CAVE_AIR.span / 2)};`,
  `  vAlpha *= 1.0 - smoothstep( 1.0 - ${glsl(CAVE_AIR.edgeFade)}, 1.0, max( reach.x, reach.y ) );`,
  `  vLit = vec3( kind.x < ${glsl(KIND.splash + 0.5)} ? ${glsl(CAVE_AIR.dripDark)} : ${glsl(CAVE_AIR.moteDark)} ) + fireAt( at.xz );`,
  '  vec4 view = viewMatrix * vec4( at, 1.0 );',
  '  gl_PointSize = vAlpha > 0.0 ? size * uScale / max( 0.1, -view.z ) : 0.0;',
  '  gl_Position = vAlpha > 0.0 ? projectionMatrix * view : vec4( 2.0, 2.0, 2.0, 1.0 );',
  '}',
].join('\n');

const FRAGMENT: string = [
  'uniform vec3 uWater;',
  'uniform vec3 uDust;',
  'varying vec3 vLit;',
  'varying float vAlpha;',
  'varying float vKind;',
  'void main() {',
  '  vec2 p = gl_PointCoord - vec2( 0.5 );',
  `  float drop = exp( -p.x * p.x * ${glsl(CAVE_AIR.streak * CAVE_AIR.streak * 4)} ) * ( 1.0 - smoothstep( ${glsl(CAVE_AIR.dropBody)}, 0.5, abs( p.y ) ) );`,
  '  float round = 1.0 - smoothstep( 0.0, 0.5, length( p ) );',
  `  float shape = vKind < ${glsl(KIND.drip + 0.5)} ? drop : round * round;`,
  `  vec3 tint = vKind < ${glsl(KIND.splash + 0.5)} ? uWater : uDust;`,
  '  gl_FragColor = vec4( tint * vLit * shape * vAlpha, shape * vAlpha );',
  '}',
].join('\n');

function airGeometry(drips: number, motes: number): BufferGeometry {
  const seeds: number[] = [];
  const kinds: number[] = [];
  const add = (seed: readonly number[], kind: number, part: number): void => {
    seeds.push(...seed);
    kinds.push(kind, part);
  };
  const addDrip = (index: number): void => {
    const seed: readonly number[] = seedOf(index + 1, 3);
    add(seed, KIND.drip, 0);
    for (let part: number = 0; part < CAVE_AIR.splash; part += 1) add(seed, KIND.splash, (part * HASH.turn) % 1);
  };
  let drip: number = 0;
  let mote: number = 0;
  while (drip < drips || mote < motes) {
    if (mote >= motes || (drip < drips && drip * motes <= mote * drips)) {
      addDrip(drip);
      drip += 1;
    } else {
      add(seedOf(mote + 1, 11), KIND.mote, 0);
      mote += 1;
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array((seeds.length / 4) * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(new Float32Array(seeds), 4));
  geometry.setAttribute('kind', new BufferAttribute(new Float32Array(kinds), 2));
  return geometry;
}

export function createCaveAir(zone: ZoneDef, mobile: boolean): CaveAir | null {
  const look: CaveAirLook | null = caveAirLook(zone);
  if (look === null) return null;
  const share: number = mobile ? CAVE_AIR.phoneShare : 1;
  const geometry: BufferGeometry = airGeometry(Math.round(look.drips * share), Math.round(look.motes * share));
  const total: number = geometry.getAttribute('position').count;
  const time: IUniform<number> = { value: 0 };
  const focus: IUniform<Vector3> = { value: new Vector3(0, zone.floorHeight, 0) };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: time, uFocus: focus, uScale: { value: CAVE_AIR.pointScale }, uWater: { value: new Color(look.water) }, uDust: { value: new Color(look.dust) }, ...LIFT_UNIFORMS, uZoneLightMap: ZONE_LIGHT_UNIFORMS.uZoneLightMap, uZoneLightArea: ZONE_LIGHT_UNIFORMS.uZoneLightArea, uZoneLightGains: ZONE_LIGHT_UNIFORMS.uZoneLightGains, uZoneLightOn: ZONE_LIGHT_UNIFORMS.uZoneLightOn },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points: Points = new Points(geometry, material);
  points.frustumCulled = false;
  skipRainMirror(points);
  return {
    points,
    update(now: number, x: number, z: number): void {
      time.value = now;
      focus.value.set(x, zone.floorHeight, z);
    },
    setDensity(density: number): void {
      geometry.setDrawRange(0, Math.round(total * Math.min(1, Math.max(0, density))));
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
