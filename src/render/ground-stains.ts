import type { BoxGeometry, IUniform, Object3D } from 'three';
import { AddEquation, BackSide, CustomBlending, Mesh, OneFactor, ShaderMaterial, SrcColorFactor, Vector2, Vector3, ZeroFactor } from 'three';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { DeathElement } from './death-bursts.ts';
import { FLOOR_CRACKS_GLSL } from './floor-cracks.ts';
import type { Matter } from './struck-matter.ts';
import { GROUND_DECAL_FRAGMENT, GROUND_DECAL_VERTEX, groundDecalBox, groundDecalUniforms, layOnGround, sharedGeometry } from './ground-decal.ts';

export const GROUND_STAINS = {
  slots: 14,
  kept: 10,
  life: 26,
  fade: 6,
  hurry: 1.2,
  wait: 0.14,
  spread: 11,
  showIn: 0.1,
  order: 3,
  seeds: 40,
  killReach: 1.25,
  hitReach: 0.72,
  hitFrom: 0.55,
  hitStrength: 0.75,
  killAhead: 0.55,
  hitAhead: 0.8,
  charReach: 0.5,
  charMost: 1.9,
  charLeast: 0.7,
  charWait: 0.02,
  fallReach: 1.7,
  fallWait: 0.55,
  fallPace: 0.11,
} as const;

export type StainShape = 'splash' | 'char' | 'pool' | 'cracks';

const SHAPES: Readonly<Record<StainShape, number>> = { splash: 0, char: 1, pool: 2, cracks: 3 };

export interface StainLook {
  readonly shape: StainShape;
  readonly tint: readonly [number, number, number];
  readonly size: number;
  readonly pace?: number;
}

export const CHAR: StainLook = { shape: 'char', tint: [0.42, 0.38, 0.37], size: 1 };

export const CRACKS: StainLook = { shape: 'cracks', tint: [0.13, 0.12, 0.13], size: 1 };

export const FALLEN_POOL: StainLook = { shape: 'pool', tint: [0.2, 0.03, 0.03], size: 1, pace: GROUND_STAINS.fallPace };

export const STAIN_LOOKS: Readonly<Record<BodyMaterial, StainLook>> = {
  flesh: { shape: 'splash', tint: [0.24, 0.045, 0.04], size: 1 },
  hide: { shape: 'splash', tint: [0.25, 0.08, 0.055], size: 1.05 },
  armour: { shape: 'splash', tint: [0.22, 0.22, 0.24], size: 0.8 },
  chitin: { shape: 'splash', tint: [0.24, 0.23, 0.1], size: 0.95 },
  bone: { shape: 'splash', tint: [0.42, 0.37, 0.32], size: 0.85 },
};

export function killStain(material: BodyMaterial, element: DeathElement): StainLook {
  return element === 'burn' || element === 'lightning' ? CHAR : STAIN_LOOKS[material];
}

export function stainOf(matter: Matter, killed: boolean, element: DeathElement): StainLook | null {
  if (matter === 'storm') return killed ? CHAR : null;
  return killed ? killStain(matter, element) : STAIN_LOOKS[matter];
}

const FRAGMENT: string = `
uniform vec3 uTint;
uniform float uGrown;
uniform float uShown;
uniform float uShape;
uniform vec2 uSeed;
${GROUND_DECAL_FRAGMENT.join('\n')}
float splash(vec2 p, float rough) {
  vec2 pool = p - vec2(0.0, -0.3);
  float edge = 0.3 * uGrown;
  float body = 1.0 - smoothstep(edge - 0.05, edge + 0.05, length(pool * vec2(1.12, 0.86)) + (rough - 0.5) * 0.62);
  vec2 from = p - vec2(0.0, -0.62);
  float far = length(from);
  float turn = atan(from.x, from.y);
  vec2 grid = vec2(turn * 9.0, far * 7.0) + uSeed;
  vec2 cell = floor(grid);
  float pick = decalHash(cell);
  vec2 off = fract(grid) - 0.5 - (vec2(decalHash(cell + 7.1), decalHash(cell + 3.7)) - 0.5) * 0.5;
  float size = mix(0.1, 0.3, decalHash(cell + 11.3));
  float drop = 1.0 - smoothstep(size - 0.07, size + 0.05, length(off * vec2(1.0, 0.62)));
  float rare = step(0.22 + 0.4 * far + 0.36 * abs(turn), pick);
  float flown = 1.0 - smoothstep(uGrown * 1.7 - 0.1, uGrown * 1.7, far);
  return max(body, drop * rare * flown * 0.92);
}
float charred(vec2 p, float rough) {
  float far = length(p);
  vec2 way = p / max(far, 0.0001);
  float ray = decalNoise(way * 3.6 + uSeed);
  float edge = (0.3 + 0.62 * ray * ray) * uGrown;
  float body = 1.0 - smoothstep(edge * 0.3, edge + 0.06, far + (rough - 0.5) * 0.24);
  float flakes = smoothstep(0.34, 0.62, rough + (1.0 - far) * 0.22);
  return min(1.0, body * mix(0.35, 1.0, flakes));
}
float pooled(vec2 p, float rough) {
  float slow = decalNoise(p * 1.7 + uSeed);
  float edge = 0.72 * uGrown;
  return 1.0 - smoothstep(edge - 0.05, edge + 0.03, length(p * vec2(0.94, 1.1)) + (slow - 0.5) * 0.42 + (rough - 0.5) * 0.1);
}
${FLOOR_CRACKS_GLSL}void main() {
  vec2 p;
  float share = onGround(p);
  float rim = 1.0 - smoothstep(0.82, 0.98, length(p));
  if (share <= 0.0 || rim <= 0.0 || uShown <= 0.0) discard;
  float rough = decalNoise(p * 4.6 + uSeed) * 0.62 + decalNoise(p * 11.0 - uSeed) * 0.38;
  float mask = uShape > 2.5 ? cracked(p) : uShape > 1.5 ? pooled(p, rough) : uShape > 0.5 ? charred(p, rough) : splash(p, rough);
  float lip = uShape > 2.5 ? crackLip(p, mask) * rim * uShown * share : 0.0;
  mask *= rim;
  float depth = clamp(mask * uShown * share, 0.0, 1.0) * (0.62 + 0.5 * rough);
  gl_FragColor = vec4(mix(vec3(1.0), uTint, depth) * (1.0 + lip), 1.0);
}
`;

const STAIN_BOX: BoxGeometry = sharedGeometry(groundDecalBox(1));

interface Uniforms {
  readonly tint: IUniform<Vector3>;
  readonly grown: IUniform<number>;
  readonly shown: IUniform<number>;
  readonly shape: IUniform<number>;
  readonly seed: IUniform<Vector2>;
}

interface Stain extends Uniforms {
  readonly mesh: Mesh<BoxGeometry, ShaderMaterial>;
  live: boolean;
  age: number;
  strength: number;
  pace: number;
  order: number;
}

export interface StainSpot {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly radius: number;
  readonly strength: number;
  readonly wait: number;
}

export interface GroundStains {
  lay(look: StainLook, spot: StainSpot): void;
  update(dt: number): void;
  clear(): void;
}

function smooth(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function stainShown(age: number): number {
  return smooth(age / GROUND_STAINS.showIn) * (1 - smooth((age - GROUND_STAINS.life + GROUND_STAINS.fade) / GROUND_STAINS.fade));
}

export function stainGrown(age: number, pace: number = 1): number {
  return 1 - Math.exp(-Math.max(0, age) * GROUND_STAINS.spread * pace);
}

export function stainTurn(dirX: number, dirZ: number): number {
  return Math.atan2(-dirX, -dirZ);
}

function createStain(): Stain {
  const tint: IUniform<Vector3> = { value: new Vector3(1, 1, 1) };
  const grown: IUniform<number> = { value: 0 };
  const shown: IUniform<number> = { value: 0 };
  const shape: IUniform<number> = { value: 0 };
  const seed: IUniform<Vector2> = { value: new Vector2() };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: GROUND_DECAL_VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...groundDecalUniforms(1), uTint: tint, uGrown: grown, uShown: shown, uShape: shape, uSeed: seed },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: BackSide,
    forceSinglePass: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: ZeroFactor,
    blendDst: SrcColorFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  const mesh: Mesh<BoxGeometry, ShaderMaterial> = new Mesh(STAIN_BOX, material);
  mesh.renderOrder = GROUND_STAINS.order;
  layOnGround(mesh);
  return { mesh, tint, grown, shown, shape, seed, live: false, age: 0, strength: 0, pace: 1, order: 0 };
}

export function groundStainKeeper(): Mesh {
  return createStain().mesh;
}

export function createGroundStains(parent: Object3D, chance: () => number = Math.random): GroundStains {
  const stains: readonly Stain[] = Array.from({ length: GROUND_STAINS.slots }, createStain);
  for (const stain of stains) {
    stain.mesh.visible = false;
    parent.add(stain.mesh);
  }
  let laid: number = 0;
  const lift = (stain: Stain): void => {
    stain.live = false;
    stain.mesh.visible = false;
  };
  const makeRoom = (): void => {
    const lying: Stain[] = stains.filter((stain: Stain): boolean => stain.live).toSorted((a: Stain, b: Stain): number => b.order - a.order);
    for (const old of lying.slice(GROUND_STAINS.kept - 1)) old.age = Math.max(old.age, GROUND_STAINS.life - GROUND_STAINS.fade);
  };
  return {
    lay(look: StainLook, spot: StainSpot): void {
      makeRoom();
      const free: Stain | undefined = stains.find((stain: Stain): boolean => !stain.live);
      if (free === undefined) return;
      laid += 1;
      free.live = true;
      free.order = laid;
      free.age = -spot.wait;
      free.strength = spot.strength;
      free.tint.value.set(look.tint[0], look.tint[1], look.tint[2]);
      free.shape.value = SHAPES[look.shape];
      free.pace = look.pace ?? 1;
      free.seed.value.set(chance() * GROUND_STAINS.seeds, chance() * GROUND_STAINS.seeds);
      free.mesh.position.set(spot.x, 0, spot.z);
      free.mesh.rotation.set(-Math.PI / 2, 0, stainTurn(spot.dirX, spot.dirZ));
      free.mesh.scale.setScalar(spot.radius * look.size);
      free.mesh.visible = false;
    },
    update(dt: number): void {
      let lying: number = 0;
      for (const stain of stains) lying += stain.live ? 1 : 0;
      const crowded: boolean = lying > GROUND_STAINS.kept;
      for (const stain of stains) {
        if (!stain.live) continue;
        const leaving: boolean = stain.age >= GROUND_STAINS.life - GROUND_STAINS.fade;
        stain.age += leaving && crowded ? (dt * GROUND_STAINS.fade) / GROUND_STAINS.hurry : dt;
        if (stain.age >= GROUND_STAINS.life) {
          lift(stain);
          continue;
        }
        stain.shown.value = stainShown(stain.age) * stain.strength;
        stain.grown.value = stainGrown(stain.age, stain.pace);
        stain.mesh.visible = stain.age > 0;
      }
    },
    clear(): void {
      for (const stain of stains) lift(stain);
    },
  };
}
