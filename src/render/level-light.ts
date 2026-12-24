import type { IUniform, Object3D } from 'three';
import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three';
import type { PlayerState, World } from '../../sim/world/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { LEVEL_GOLD } from './effects-palette.ts';
import type { FlashLights } from './flash-lights.ts';
import { glsl } from './glsl.ts';
import { floorUp } from './terrain-lift.ts';

const LEVEL_GLOW = { height: 2.2, intensity: 80, rise: 0.09, decay: 2.3 } as const;

export const LEVEL_LIGHT = {
  total: 1.7,
  rush: 8.5,
  onset: 0.07,
  liftFrom: 0.5,
  liftFor: 1,
  fadeFrom: 0.95,
  height: 7.2,
  foot: 0.62,
  crown: 1.35,
  segments: 44,
  gain: 1.25,
  front: 0.34,
  order: 8,
  gold: '#ffb648',
  hot: '#fff0cc',
} as const;

export interface LevelLightPose {
  readonly head: number;
  readonly tail: number;
  readonly strength: number;
}

const DARK: LevelLightPose = { head: 0, tail: 0, strength: 0 };

function smooth(value: number): number {
  const t: number = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function levelLightPose(age: number): LevelLightPose {
  if (age < 0 || age >= LEVEL_LIGHT.total) return DARK;
  return {
    head: 1 - Math.exp(-age * LEVEL_LIGHT.rush),
    tail: smooth((age - LEVEL_LIGHT.liftFrom) / LEVEL_LIGHT.liftFor),
    strength: smooth(age / LEVEL_LIGHT.onset) * (1 - smooth((age - LEVEL_LIGHT.fadeFrom) / (LEVEL_LIGHT.total - LEVEL_LIGHT.fadeFrom))),
  };
}

const VERTEX: string = `
varying vec3 vWay;
varying float vHigh;
varying float vFacing;
void main() {
  float high = position.y + 0.5;
  float reach = mix( ${glsl(LEVEL_LIGHT.foot)}, ${glsl(LEVEL_LIGHT.crown)}, high * high );
  vec3 at = vec3( position.x * reach, high * ${glsl(LEVEL_LIGHT.height)}, position.z * reach );
  vWay = vec3( position.x, position.z, high );
  vHigh = high;
  vec4 view = modelViewMatrix * vec4( at, 1.0 );
  vec3 side = normalize( normalMatrix * vec3( position.x, 0.0, position.z ) );
  vFacing = abs( dot( side, normalize( - view.xyz ) ) );
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT: string = `
uniform float uClock;
uniform float uHead;
uniform float uTail;
uniform float uStrength;
uniform vec3 uGold;
uniform vec3 uHot;
varying vec3 vWay;
varying float vHigh;
varying float vFacing;
float hash( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}
float noise( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec4 low = vec4( hash( i ), hash( i + vec3( 1.0, 0.0, 0.0 ) ), hash( i + vec3( 0.0, 1.0, 0.0 ) ), hash( i + vec3( 1.0, 1.0, 0.0 ) ) );
  vec4 top = vec4( hash( i + vec3( 0.0, 0.0, 1.0 ) ), hash( i + vec3( 1.0, 0.0, 1.0 ) ), hash( i + vec3( 0.0, 1.0, 1.0 ) ), hash( i + 1.0 ) );
  vec4 mid = mix( low, top, f.z );
  vec2 row = mix( mid.xz, mid.yw, f.x );
  return mix( row.x, row.y, f.y );
}
void main() {
  float body = noise( vec3( vWay.xy * 2.3 + 11.0, vWay.z * 1.6 - uClock * 2.2 ) );
  float fine = noise( vec3( vWay.xy * 8.5 + 31.0, vWay.z * 1.1 - uClock * 3.4 ) );
  float ray = smoothstep( 0.52, 0.92, fine ) * ( 0.35 + body );
  float ragged = ( body - 0.5 ) * 0.34;
  float under = 1.0 - smoothstep( uHead - 0.22, uHead + 0.02, vHigh + ragged * uHead );
  float over = mix( 1.0, smoothstep( uTail - 0.24, uTail + 0.1, vHigh + ragged ), smoothstep( 0.0, 0.06, uTail ) );
  float thin = pow( 1.0 - vHigh, 1.25 );
  float edge = pow( smoothstep( 0.1, 1.0, vFacing ), 1.7 );
  float foot = smoothstep( 0.0, 0.2, vHigh + ragged * 0.42 );
  float veil = gl_FrontFacing ? mix( ${glsl(LEVEL_LIGHT.front)}, 1.0, smoothstep( 0.2, 0.5, vHigh ) ) : 1.0;
  float glow = ( 0.05 + 0.17 * body + 1.2 * ray ) * under * min( 1.0, over ) * thin * edge * foot * veil * uStrength;
  gl_FragColor = vec4( mix( uGold, uHot, clamp( ray * 0.9 + ( 1.0 - vHigh ) * 0.12, 0.0, 1.0 ) ) * glow * ${glsl(LEVEL_LIGHT.gain)}, 1.0 );
}
`;

export function flashLevel(flashes: Pick<FlashLights, 'flash'>, at: Vec2): void {
  flashes.flash(at.x, LEVEL_GLOW.height, at.z, LEVEL_GOLD, LEVEL_GLOW.intensity, LEVEL_GLOW.rise, LEVEL_GLOW.decay);
}

export interface LevelLight {
  readonly keeper: Mesh;
  rise(hero: number): void;
  update(dt: number, world: World): void;
  clear(): void;
}

export interface LevelMoment {
  readonly camera: { levelUp(): void };
  readonly light: Pick<LevelLight, 'rise'>;
  readonly flashes: Pick<FlashLights, 'flash'>;
  readonly still: boolean;
}

export function lightHero(moment: LevelMoment, hero: number, at: Vec2): void {
  moment.camera.levelUp();
  if (!moment.still) moment.light.rise(hero);
  flashLevel(moment.flashes, at);
}

export function createLevelLight(parent: Object3D): LevelLight {
  const clock: IUniform<number> = { value: 0 };
  const head: IUniform<number> = { value: 0 };
  const tail: IUniform<number> = { value: 0 };
  const strength: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    uniforms: { uClock: clock, uHead: head, uTail: tail, uStrength: strength, uGold: { value: new Color(LEVEL_LIGHT.gold) }, uHot: { value: new Color(LEVEL_LIGHT.hot) } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  material.forceSinglePass = true;
  const mesh: Mesh = new Mesh(new CylinderGeometry(1, 1, 1, LEVEL_LIGHT.segments, 6, true), material);
  mesh.name = 'level-light';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = LEVEL_LIGHT.order;
  parent.add(mesh);
  let rising: number | null = null;
  let age: number = 0;
  const clear = (): void => {
    rising = null;
    mesh.visible = false;
  };
  return {
    keeper: new Mesh(mesh.geometry, material),
    clear,
    rise(hero: number): void {
      rising = hero;
      age = 0;
    },
    update(dt: number, world: World): void {
      if (rising === null) return;
      const hero: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === rising);
      if (hero === undefined || !hero.alive || age >= LEVEL_LIGHT.total) {
        clear();
        return;
      }
      const pose: LevelLightPose = levelLightPose(age);
      head.value = pose.head;
      tail.value = pose.tail;
      strength.value = pose.strength;
      clock.value += dt;
      mesh.position.set(hero.pos.x, floorUp(hero.pos.x, 0, hero.pos.z), hero.pos.z);
      mesh.visible = true;
      age += dt;
    },
  };
}
