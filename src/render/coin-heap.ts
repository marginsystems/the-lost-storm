import type { IUniform, WebGLProgramParametersWithUniforms } from 'three';
import { Color, DynamicDrawUsage, InstancedMesh, LatheGeometry, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, Vector2, Vector3 } from 'three';
import type { CoinPose, CoinSlot } from './coin-fall.ts';
import { coinPose, COINS } from './coin-fall.ts';
import { COIN_PULL, pullPose, pullStart, pullTime } from './coin-pull.ts';
import type { PullPose } from './coin-pull.ts';
import { glsl } from './glsl.ts';

export const COIN_LOOK = {
  capacity: 240,
  segments: 26,
  rim: 0.86,
  dish: 0.42,
  gold: '#ad8a40',
  shine: '#ffeab4',
  metalness: 0.62,
  roughness: 0.3,
  skyGain: 0.16,
  keyGain: 2.6,
  keyTight: 34,
  edgeGain: 0.36,
  groove: 0.76,
  grooveWidth: 0.07,
  engraved: 0.5,
  worn: 0.72,
  key: { x: 0.42, y: 0.8, z: 0.43 },
} as const;

export interface CoinPile {
  place(age: number, fromX: number, fromZ: number, x: number, floor: number, z: number): void;
  pull(): void;
  release(): void;
}

export interface CoinHeap {
  readonly mesh: InstancedMesh;
  add(slots: readonly CoinSlot[]): CoinPile;
  update(dt: number, hero: Vector3): void;
  forgetPulled(): void;
  standIn(): InstancedMesh;
}

interface CoinThrow {
  readonly age: number;
  readonly fromX: number;
  readonly fromZ: number;
  readonly x: number;
  readonly floor: number;
  readonly z: number;
}

interface CoinTaking {
  readonly thrown: CoinThrow | null;
  readonly starts: readonly number[];
  since: number;
}

interface Pile {
  readonly slots: readonly CoinSlot[];
  readonly matrices: Float32Array;
  settled: boolean;
  gone: boolean;
  thrown: CoinThrow | null;
  taking: CoinTaking | null;
}

function coinGeometry(): LatheGeometry {
  const half: number = COINS.thickness / 2;
  const { radius } = COINS;
  const dished: number = half * COIN_LOOK.dish;
  const inner: number = radius * COIN_LOOK.rim;
  const profile: readonly (readonly [number, number])[] = [
    [0.0001, -dished],
    [inner * 0.94, -dished],
    [inner, -half],
    [radius * 0.97, -half],
    [radius, -half * 0.7],
    [radius, half * 0.7],
    [radius * 0.97, half],
    [inner, half],
    [inner * 0.94, dished],
    [0.0001, dished],
  ];
  return new LatheGeometry(profile.map(([x, y]: readonly [number, number]): Vector2 => new Vector2(x, y)), COIN_LOOK.segments);
}

const FACE: string = `
  float coinReach = length( vCoin.xz ) / ${glsl(COINS.radius)};
  float coinTurn = atan( vCoin.z, vCoin.x );
  float coinGroove = 1.0 - smoothstep( 0.0, ${glsl(COIN_LOOK.grooveWidth)}, abs( coinReach - ${glsl(COIN_LOOK.groove)} ) );
  float coinBolt = 1.0 - smoothstep( 0.0, 0.05, coinReach - 0.5 * ( 0.42 + 0.58 * pow( abs( cos( coinTurn * 2.0 ) ), 5.0 ) ) );
  diffuseColor.rgb *= mix( 1.0, ${glsl(COIN_LOOK.engraved)}, coinGroove ) * mix( ${glsl(COIN_LOOK.worn)}, 1.12, max( coinBolt, smoothstep( 0.8, 0.9, coinReach ) ) );
`;

const SHINE: string = `
  vec3 coinEye = normalize( vViewPosition );
  vec3 coinWay = inverseTransformDirection( reflect( - coinEye, normal ), viewMatrix );
  float coinSky = smoothstep( -0.15, 0.95, coinWay.y );
  float coinKey = pow( max( 0.0, dot( coinWay, normalize( vec3( ${glsl(COIN_LOOK.key.x)}, ${glsl(COIN_LOOK.key.y)}, ${glsl(COIN_LOOK.key.z)} ) ) ) ), ${glsl(COIN_LOOK.keyTight)} );
  float coinEdge = pow( max( 0.0, 1.0 - max( 0.0, dot( coinEye, normal ) ) ), 3.0 );
  totalEmissiveRadiance += uCoinShine * diffuseColor.rgb * ( coinSky * coinSky * ${glsl(COIN_LOOK.skyGain)} + coinKey * ${glsl(COIN_LOOK.keyGain)} + coinEdge * ${glsl(COIN_LOOK.edgeGain)} );
`;

export function shineCoins(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>, shine: IUniform<Color>): void {
  shader.uniforms['uCoinShine'] = shine;
  shader.vertexShader = `varying vec3 vCoin;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCoin = position;')}`;
  shader.fragmentShader = `uniform vec3 uCoinShine;\nvarying vec3 vCoin;\n${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${FACE}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SHINE}`)}`;
}

function coinMaterial(): MeshStandardMaterial {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ color: new Color(COIN_LOOK.gold), metalness: COIN_LOOK.metalness, roughness: COIN_LOOK.roughness });
  const shine: IUniform<Color> = { value: new Color(COIN_LOOK.shine) };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => shineCoins(shader, shine);
  material.customProgramCacheKey = (): string => 'loot-coin';
  return material;
}

export function createCoinHeap(): CoinHeap {
  const geometry: LatheGeometry = coinGeometry();
  const material: MeshStandardMaterial = coinMaterial();
  const depth: MeshDepthMaterial = new MeshDepthMaterial();
  const make = (count: number): InstancedMesh => {
    const made: InstancedMesh = new InstancedMesh(geometry, material, count);
    made.castShadow = true;
    made.receiveShadow = true;
    made.frustumCulled = false;
    made.customDepthMaterial = depth;
    return made;
  };
  const mesh: InstancedMesh = make(COIN_LOOK.capacity);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.visible = false;
  const stand: InstancedMesh = make(1);
  const piles: Pile[] = [];
  let changed: boolean = false;
  const matrix: Matrix4 = new Matrix4();
  const at: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const aim: Vector3 = new Vector3();
  const turned: Quaternion = new Quaternion();
  const spun: Quaternion = new Quaternion();
  const size: Vector3 = new Vector3(1, 1, 1);

  const fall = (pile: Pile, thrown: CoinThrow, age: number): void => {
    const { fromX, fromZ, x, floor, z } = thrown;
    for (const [index, slot] of pile.slots.entries()) {
      const pose: CoinPose = coinPose(age, slot);
      at.set(fromX + (x + slot.x - fromX) * pose.share, floor + slot.y + pose.height + COINS.radius * Math.abs(Math.sin(pose.turn)), fromZ + (z + slot.z - fromZ) * pose.share);
      axis.set(Math.cos(slot.way), 0, Math.sin(slot.way));
      matrix.compose(at, turned.setFromAxisAngle(axis, pose.turn), size.setScalar(pose.size)).toArray(pile.matrices, index * 16);
    }
    pile.settled = age >= COINS.rest;
  };

  const drawIn = (pile: Pile, taking: CoinTaking, hero: Vector3, first: number): void => {
    if (taking.thrown !== null && !pile.settled) fall(pile, taking.thrown, taking.thrown.age + taking.since);
    for (const [index, start] of taking.starts.entries()) {
      const pose: PullPose = pullPose(taking.since, start);
      matrix.fromArray(pile.matrices, index * 16).decompose(at, turned, size);
      at.lerp(aim.set(hero.x, hero.y + COIN_PULL.aim, hero.z), pose.share);
      at.y += pose.lift;
      axis.set(Math.cos(index), 0, Math.sin(index));
      matrix.compose(at, turned.premultiply(spun.setFromAxisAngle(axis, pose.turn)), size.multiplyScalar(pose.size)).toArray(mesh.instanceMatrix.array, (first + index) * 16);
    }
    size.setScalar(1);
  };

  return {
    mesh,
    add(slots: readonly CoinSlot[]): CoinPile {
      const pile: Pile = { slots, matrices: new Float32Array(slots.length * 16), settled: false, gone: false, thrown: null, taking: null };
      piles.push(pile);
      changed = true;
      return {
        place(age: number, fromX: number, fromZ: number, x: number, floor: number, z: number): void {
          const last: CoinThrow | null = pile.thrown;
          if (pile.settled && age >= COINS.rest && last !== null && last.x === x && last.floor === floor && last.z === z) return;
          pile.thrown = { age, fromX, fromZ, x, floor, z };
          fall(pile, pile.thrown, age);
          changed = true;
        },
        pull(): void {
          const age: number = pile.thrown?.age ?? COINS.rest;
          pile.taking = { thrown: pile.thrown, starts: slots.map((slot: CoinSlot, index: number): number => pullStart(index, slot.delay + slot.flight - age)), since: 0 };
          changed = true;
        },
        release(): void {
          pile.gone = true;
          changed = true;
        },
      };
    },
    update(dt: number, hero: Vector3): void {
      if (!changed) return;
      changed = false;
      const target = mesh.instanceMatrix.array;
      let count: number = 0;
      for (let index: number = piles.length - 1; index >= 0; index -= 1) {
        const pile: Pile | undefined = piles[index];
        if (pile === undefined) continue;
        if (pile.gone) {
          piles.splice(index, 1);
          continue;
        }
        if (pile.taking !== null) {
          pile.taking.since += dt;
          pile.gone = pile.taking.since >= pullTime(pile.taking.starts);
          changed = true;
        }
        if (count + pile.slots.length > COIN_LOOK.capacity) continue;
        if (pile.taking === null) target.set(pile.matrices, count * 16);
        else drawIn(pile, pile.taking, hero, count);
        count += pile.slots.length;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    },
    forgetPulled(): void {
      for (const pile of piles) if (pile.taking !== null) pile.gone = true;
      changed = true;
    },
    standIn: (): InstancedMesh => stand,
  };
}
