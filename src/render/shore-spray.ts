import type { DataTexture, IUniform } from 'three';
import { Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import type { ShoreProp } from '../../sim/content/story-types.ts';
import type { PropDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { filledShader } from './glsl.ts';
import { propReach } from './shore-grass.ts';
import { SHORE_GROUND_LOOK } from './shore-ground-shader.ts';
import { shoreNoiseAt } from './shore-pools.ts';
import { SHORE_SEA_LOOK } from './shore-sea-shader.ts';

export const SHORE_SPRAY = {
  name: 'shore-spray',
  surf: { from: -12, to: 0.4 },
  drops: 72,
  phoneDrops: 26,
  mistShare: 0.34,
  renderOrder: 21,
  skirt: 0.55,
  fan: 1.55,
  colour: '#a3b3c1',
} as const;

export const SHORE_SPRAY_LOOK = {
  burst: { last: 0.3, stagger: 0.055, early: 0.012, appear: 0.06, fade: 1.6, slowest: 0.4, least: 0.6, vary: 0.8 },
  drop: { rise: 2.9, riseMore: 3.1, fall: 5.4, out: 1.1, small: 0.034, grow: 0.03, alpha: 0.9, streak: 1.1, soft: 0.02 },
  mist: { rise: 1.5, riseMore: 1.5, fall: 1.3, out: 0.75, small: 0.42, grow: 1.25, alpha: 0.4, streak: 0.1, soft: 0.5 },
  torn: { scale: 0.62, from: 0.36, to: 0.84, apart: 7, climb: 0.05, core: 0.05, noise: 1, body: 0.26 },
} as const;

const TURN: number = Math.PI * 2;

export interface SprayRock {
  readonly x: number;
  readonly z: number;
  readonly reach: number;
  readonly turn: number;
}

export interface ShoreSpray {
  readonly mesh: Mesh;
  show(share: number): void;
  update(time: number): void;
  dispose(): void;
}

export function swellTurn(noise: DataTexture, at: ReadonlyVec2): number {
  const { wide, mid, midShift, turnCos, turnSin } = SHORE_GROUND_LOOK.noise;
  const broad: number = shoreNoiseAt(noise, at.x * wide, at.z * wide, 0);
  const near: number = shoreNoiseAt(noise, (at.x * turnCos - at.z * turnSin) * mid + midShift, (at.x * turnSin + at.z * turnCos) * mid + midShift, 0);
  const { length, warp, fray } = SHORE_SEA_LOOK.swell;
  return 0.25 - (at.z * length + (broad + near * fray) * warp) / TURN;
}

export function surfRocks(props: readonly ShoreProp[], defs: ReadonlyMap<string, PropDef>, noise: DataTexture): readonly SprayRock[] {
  const { from, to } = SHORE_SPRAY.surf;
  return props.flatMap((placed: ShoreProp): SprayRock[] => {
    const def: PropDef | undefined = defs.get(placed.prop);
    if (def === undefined || placed.z < from || placed.z > to) return [];
    return [{ x: placed.x, z: placed.z, reach: propReach(def) * placed.scale * SHORE_SPRAY.skirt, turn: swellTurn(noise, placed) }];
  });
}

const VERTEX: string = `
attribute vec4 aRock;
attribute vec4 aDice;
attribute float aMist;
uniform float uTime;
varying vec2 vAcross;
varying float vShown;
varying float vMist;
varying float vLift;
varying vec2 vTear;
#include <fog_pars_vertex>
void main() {
  float period = 6.2831853 / $swell.rate$;
  float age = fract( uTime / period + aRock.w + $burst.early$ - aDice.x * $burst.stagger$ );
  float part = clamp( age / $burst.last$, 0.0, 1.0 );
  float seconds = age * period;
  float rise = mix( $drop.rise$ + aDice.y * $drop.riseMore$, $mist.rise$ + aDice.y * $mist.riseMore$, aMist );
  float fall = mix( $drop.fall$, $mist.fall$, aMist );
  float outward = mix( $drop.out$, $mist.out$, aMist ) * ( $burst.slowest$ + aDice.z );
  float up = rise * seconds - fall * seconds * seconds;
  vec2 way = vec2( sin( aDice.w ), - cos( aDice.w ) );
  vec2 spot = aRock.xy + way * ( aRock.z + outward * seconds );
  float size = mix( $drop.small$ + $drop.grow$ * part, $mist.small$ + $mist.grow$ * part, aMist ) * ( $burst.least$ + aDice.z * $burst.vary$ );
  vShown = smoothstep( 0.0, $burst.appear$, part ) * pow( 1.0 - part, $burst.fade$ ) * step( 0.0, up + size ) * mix( $drop.alpha$, $mist.alpha$, aMist );
  vAcross = position.xy * 2.0;
  vTear = position.xy * $torn.scale$ + aDice.xy * $torn.apart$ + vec2( 0.0, - seconds * $torn.climb$ );
  vec4 mvPosition = modelViewMatrix * vec4( spot.x, max( up, 0.0 ), spot.y, 1.0 );
  vec2 moving = ( modelViewMatrix * vec4( way.x * outward, rise - 2.0 * fall * seconds, way.y * outward, 0.0 ) ).xy;
  float pace = length( moving );
  vec2 along = moving / max( pace, 0.001 );
  vec2 corner = along * position.y * ( 1.0 + pace * mix( $drop.streak$, $mist.streak$, aMist ) ) + vec2( along.y, - along.x ) * position.x;
  vMist = aMist;
  vLift = max( up, 0.0 ) + dot( viewMatrix[ 1 ].xy, corner * size );
  mvPosition.xy += corner * size * step( 0.0001, vShown );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT: string = `
uniform sampler2D uNoise;
uniform vec3 uColour;
uniform float uShown;
varying vec2 vAcross;
varying float vShown;
varying float vMist;
varying float vLift;
varying vec2 vTear;
#include <fog_pars_fragment>
void main() {
  float body = 1.0 - smoothstep( $torn.core$, 1.0, length( vAcross ) );
  float torn = smoothstep( $torn.from$, $torn.to$, texture2D( uNoise, vTear ).r * $torn.noise$ + body * $torn.body$ );
  float clear = smoothstep( 0.0, mix( $drop.soft$, $mist.soft$, vMist ), vLift );
  gl_FragColor = vec4( uColour, body * mix( 1.0, torn, vMist ) * clear * vShown * uShown );
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function dice(n: number, salt: number): number {
  const v: number = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export function sprayGeometry(rocks: readonly SprayRock[], drops: number): InstancedBufferGeometry {
  const plane: PlaneGeometry = new PlaneGeometry(1, 1);
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.getIndex());
  geometry.setAttribute('position', plane.getAttribute('position'));
  const rock: number[] = [];
  const thrown: number[] = [];
  const mist: number[] = [];
  rocks.forEach((from: SprayRock, at: number): void => {
    for (let drop: number = 0; drop < drops; drop += 1) {
      const n: number = at * drops + drop + 1;
      rock.push(from.x, from.z, from.reach, from.turn);
      thrown.push(dice(n, 1), dice(n, 2), dice(n, 3), (dice(n, 4) * 2 - 1) * SHORE_SPRAY.fan);
      mist.push(drop < drops * SHORE_SPRAY.mistShare ? 1 : 0);
    }
  });
  geometry.setAttribute('aRock', new InstancedBufferAttribute(new Float32Array(rock), 4));
  geometry.setAttribute('aDice', new InstancedBufferAttribute(new Float32Array(thrown), 4));
  geometry.setAttribute('aMist', new InstancedBufferAttribute(new Float32Array(mist), 1));
  geometry.instanceCount = mist.length;
  return geometry;
}

function filled(source: string): string {
  return filledShader(filledShader(source, SHORE_SPRAY_LOOK), SHORE_SEA_LOOK);
}

export function sprayShaders(): { readonly vertex: string; readonly fragment: string } {
  return { vertex: filled(VERTEX), fragment: filled(FRAGMENT) };
}

export function createShoreSpray(rocks: readonly SprayRock[], noise: DataTexture, phone: boolean): ShoreSpray {
  const time: IUniform<number> = { value: 0 };
  const shown: IUniform<number> = { value: 0 };
  const { vertex, fragment } = sprayShaders();
  const material: ShaderMaterial = new ShaderMaterial({
    name: SHORE_SPRAY.name,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uNoise: { value: noise }, uColour: { value: new Color(SHORE_SPRAY.colour) }, uTime: time, uShown: shown },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const mesh: Mesh = new Mesh(sprayGeometry(rocks, phone ? SHORE_SPRAY.phoneDrops : SHORE_SPRAY.drops), material);
  mesh.name = SHORE_SPRAY.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = SHORE_SPRAY.renderOrder;
  return {
    mesh,
    show(share: number): void {
      shown.value = share * share;
    },
    update(now: number): void {
      time.value = now;
    },
    dispose(): void {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
