import type { Color, IUniform, Object3D } from 'three';
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { renderBudget } from '../mobile/quality.ts';
import { glsl } from './glsl.ts';
import type { BurstOptions } from './particles.ts';
import { burstCount } from './particles.ts';
import type { Spray } from './spark-spray.ts';
import { liftHere } from './terrain-lift.ts';

export const TONGUES = {
  loose: { desktop: 288, mobile: 96 },
  held: { desktop: 224, mobile: 48 },
  octaves: { desktop: 3, mobile: 2 },
  renderOrder: 4,
  face: 0.45,
  grain: 4.6,
  stretch: 0.42,
  scroll: 3.1,
  swayGrain: 0.4,
  swayScroll: 0.6,
  sway: 1.1,
  footWidth: 0.7,
  footTo: 0.2,
  taperFrom: 0.02,
  body: 1.75,
  contrast: 2.9,
  wear: 1.8,
  feather: 0.7,
  footFade: 0.38,
  footTear: 0.5,
  footRound: 0.3,
  threadGrain: [2.3, 0.34],
  threadScroll: 1.5,
  threadLow: 0.3,
  threadHigh: 1.35,
  sideFrom: 0.7,
  topFrom: 0.8,
  cutoff: 0.012,
  innerFrom: 0.75,
  innerTo: 2.1,
  heatGain: 0.7,
  tipCool: 0.75,
  goldFrom: 0.25,
  goldTo: 0.75,
  heartFrom: 0.7,
  heartShare: 0.55,
  crimson: [0.42, 0.03, 0.005],
  orange: [1.0, 0.24, 0.025],
  gold: [1.35, 0.58, 0.08],
  heart: [1.7, 1.15, 0.36],
  tintShare: 0.35,
  alpha: 0.62,
  cover: 0.6,
  seedSpread: [17.3, 9.1],
  perSpray: 0.5,
  liftShare: 0.5,
  tall: { min: 0.85, max: 1.35 },
  slim: 0.46,
  grownBy: 0.22,
  litBy: 0.11,
  smallest: 0.35,
  shortest: 0.001,
  stretchOut: 0.45,
  thinTo: 0.55,
  wearFrom: 0.3,
  fadeFrom: 0.6,
  leanPerSpeed: 0.12,
  looseHeat: 0.75,
} as const;

const STRIDE: number = 16;
const MOTION: number = 12;
const CORNERS: Float32Array = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]);
const INDEX: readonly number[] = [0, 1, 2, 2, 1, 3];

function rgb(channels: readonly [number, number, number]): string {
  return `vec3(${channels.map(glsl).join(', ')})`;
}

export const TONGUE_VERTEX: string = `
attribute vec4 iRoot;
attribute vec4 iForm;
attribute vec4 iTint;
attribute vec4 iState;
uniform float uGrain;
varying vec2 vUv;
varying vec2 vFlow;
varying vec3 vTint;
varying vec3 vState;
void main() {
  vUv = position.xy;
  vTint = iTint.rgb;
  vState = iState.xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), ${glsl(TONGUES.face)}));
  float across = position.x * iForm.x * 0.5;
  float along = position.y * iForm.y;
  vFlow = vec2(across, along) * uGrain + iRoot.w * vec2(${TONGUES.seedSpread.map(glsl).join(', ')});
  vec3 at = iRoot.xyz + right * across + up * along + vec3(iForm.z, 0.0, iForm.w) * position.y;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at, 1.0);
}
`;

export const TONGUE_FRAGMENT: string = `
uniform float uTime;
varying vec2 vUv;
varying vec2 vFlow;
varying vec3 vTint;
varying vec3 vState;
float tongueHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float tongueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tongueHash(i), tongueHash(i + vec2(1.0, 0.0)), u.x), mix(tongueHash(i + vec2(0.0, 1.0)), tongueHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float tongueRoll(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    sum += amp * tongueNoise(p);
    norm += amp;
    p = p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return sum / norm;
}
void main() {
  float level = vState.x;
  if (level < 0.003) discard;
  float h = vUv.y;
  float rise = uTime * ${glsl(TONGUES.scroll)};
  float bend = tongueNoise(vec2(vFlow.x * ${glsl(TONGUES.swayGrain)}, vFlow.y * ${glsl(TONGUES.swayGrain)} - rise * ${glsl(TONGUES.swayScroll)})) - 0.5;
  float side = abs(vUv.x + bend * ${glsl(TONGUES.sway)} * h);
  float wide = mix(${glsl(TONGUES.footWidth)}, 1.0, smoothstep(0.0, ${glsl(TONGUES.footTo)}, h)) * (1.0 - smoothstep(${glsl(TONGUES.taperFrom)}, 1.0, h));
  float roll = tongueRoll(vec2(vFlow.x, vFlow.y * ${glsl(TONGUES.stretch)} - rise)) - 0.5;
  float thread = mix(${glsl(TONGUES.threadLow)}, ${glsl(TONGUES.threadHigh)}, tongueNoise(vec2(vFlow.x * ${glsl(TONGUES.threadGrain[0])}, vFlow.y * ${glsl(TONGUES.threadGrain[1])} - rise * ${glsl(TONGUES.threadScroll)})));
  float shape = (wide - side) * ${glsl(TONGUES.body)} + roll * ${glsl(TONGUES.contrast)} - vState.y * ${glsl(TONGUES.wear)};
  float edge = smoothstep(0.0, ${glsl(TONGUES.footFade)}, h + roll * ${glsl(TONGUES.footTear)} * h - vUv.x * vUv.x * ${glsl(TONGUES.footRound)}) * (1.0 - smoothstep(${glsl(TONGUES.sideFrom)}, 1.0, abs(vUv.x))) * (1.0 - smoothstep(${glsl(TONGUES.topFrom)}, 1.0, h));
  float density = smoothstep(0.0, ${glsl(TONGUES.feather)}, shape) * edge * min(1.0, thread);
  if (density < ${glsl(TONGUES.cutoff)}) discard;
  float inner = smoothstep(${glsl(TONGUES.innerFrom)}, ${glsl(TONGUES.innerTo)}, shape * thread + (vState.z - 0.5) * ${glsl(TONGUES.heatGain)}) * (1.0 - h * ${glsl(TONGUES.tipCool)});
  vec3 orange = mix(${rgb(TONGUES.orange)}, vTint * ${glsl(TONGUES.orange[0])}, ${glsl(TONGUES.tintShare)});
  vec3 color = mix(${rgb(TONGUES.crimson)}, orange, density);
  color = mix(color, ${rgb(TONGUES.gold)}, smoothstep(${glsl(TONGUES.goldFrom)}, ${glsl(TONGUES.goldTo)}, inner));
  color = mix(color, ${rgb(TONGUES.heart)}, smoothstep(${glsl(TONGUES.heartFrom)}, 1.0, inner) * ${glsl(TONGUES.heartShare)});
  float a = density * ${glsl(TONGUES.alpha)} * level;
  gl_FragColor = vec4(color * a, a * ${glsl(TONGUES.cover)});
}
`;

export interface Tongue {
  x: number;
  y: number;
  z: number;
  seed: number;
  width: number;
  height: number;
  leanX: number;
  leanZ: number;
  level: number;
  wear: number;
  heat: number;
}

export interface FlameTongues {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly spray: Spray;
  readonly loose: number;
  readonly held: number;
  hold(tongue: Readonly<Tongue>, color: Color): void;
  update(dt: number, time: number): void;
  clear(): void;
}

interface TongueParts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly data: Float32Array;
  readonly buffer: InstancedInterleavedBuffer;
  readonly time: IUniform<number>;
}

function tongueParts(capacity: number, grain: number = TONGUES.grain): TongueParts {
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(CORNERS, 3));
  geometry.setIndex([...INDEX]);
  const data: Float32Array = new Float32Array(capacity * STRIDE);
  const buffer: InstancedInterleavedBuffer = new InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(DynamicDrawUsage);
  ['iRoot', 'iForm', 'iTint', 'iState'].forEach((name: string, index: number): void => {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, index * 4));
  });
  geometry.instanceCount = 0;
  const time: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    uniforms: { uTime: time, uGrain: { value: grain } },
    defines: { OCTAVES: TONGUES.octaves[renderBudget().name] },
    vertexShader: TONGUE_VERTEX,
    fragmentShader: TONGUE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    forceSinglePass: true,
    fog: false,
  });
  const mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = TONGUES.renderOrder;
  return { mesh, data, buffer, time };
}

function ease(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function looseWidth(share: number): number {
  return (TONGUES.smallest + (1 - TONGUES.smallest) * ease(share / TONGUES.grownBy)) * (1 - (1 - TONGUES.thinTo) * ease(share));
}

export function looseHeight(share: number): number {
  return (TONGUES.smallest + (1 - TONGUES.smallest) * ease(share / TONGUES.grownBy)) * (1 + TONGUES.stretchOut * ease(share));
}

export function looseLevel(share: number): number {
  return ease(share / TONGUES.litBy) * (1 - ease((share - TONGUES.fadeFrom) / (1 - TONGUES.fadeFrom)));
}

export function looseWear(share: number): number {
  return ease((share - TONGUES.wearFrom) / (1 - TONGUES.wearFrom));
}

const X: number = 0;
const Y: number = 1;
const Z: number = 2;
const VX: number = 3;
const VY: number = 4;
const VZ: number = 5;
const AGE: number = 6;
const LIFE: number = 7;
const WIDE: number = 8;
const TALL: number = 9;
const PULL: number = 10;
const DRAG: number = 11;

export function createFlameTongues(parent: Object3D, density: () => number = (): number => 1, random: () => number = Math.random, grain: number = TONGUES.grain): FlameTongues {
  const tier = renderBudget().name;
  const looseMost: number = TONGUES.loose[tier];
  const heldMost: number = TONGUES.held[tier];
  const { mesh, data, buffer, time } = tongueParts(looseMost + heldMost, grain);
  mesh.visible = false;
  parent.add(mesh);
  const motion: Float32Array = new Float32Array(looseMost * MOTION);
  const looks: Float32Array = new Float32Array(looseMost * 4);
  let loose: number = 0;
  let held: number = 0;

  const shaped: Tongue = { x: 0, y: 0, z: 0, seed: 0, width: 0, height: 0, leanX: 0, leanZ: 0, level: 0, wear: 0, heat: TONGUES.looseHeat };

  const write = (slot: number, tongue: Readonly<Tongue>, red: number, green: number, blue: number): void => {
    const at: number = slot * STRIDE;
    data[at] = tongue.x;
    data[at + 1] = tongue.y;
    data[at + 2] = tongue.z;
    data[at + 3] = tongue.seed;
    data[at + 4] = tongue.width;
    data[at + 5] = tongue.height;
    data[at + 6] = tongue.leanX;
    data[at + 7] = tongue.leanZ;
    data[at + 8] = red;
    data[at + 9] = green;
    data[at + 10] = blue;
    data[at + 12] = tongue.level;
    data[at + 13] = tongue.wear;
    data[at + 14] = tongue.heat;
  };

  const pick = (range: { readonly min: number; readonly max: number }): number => range.min + (range.max - range.min) * random();

  const throwOne = (x: number, y: number, z: number, color: Color, burst: Partial<BurstOptions>): void => {
    if (loose >= looseMost) return;
    const at: number = loose * MOTION;
    const jitter: number = burst.jitter ?? 0;
    const angle: number = Math.atan2(burst.dirX ?? 0, burst.dirZ ?? 1) + (random() - 0.5) * (burst.spread ?? Math.PI * 2);
    const speed: number = pick(burst.speed ?? { min: 0, max: 0 });
    const size: number = pick(burst.size ?? { min: 0.5, max: 1 });
    motion[at + X] = x + (random() - 0.5) * jitter;
    motion[at + Y] = y + (random() - 0.5) * jitter * 0.5;
    motion[at + Z] = z + (random() - 0.5) * jitter;
    motion[at + VX] = Math.sin(angle) * speed;
    motion[at + VY] = pick(burst.lift ?? { min: 1, max: 2 }) * TONGUES.liftShare;
    motion[at + VZ] = Math.cos(angle) * speed;
    motion[at + AGE] = 0;
    motion[at + LIFE] = pick(burst.life ?? { min: 0.3, max: 0.5 });
    const tall: number = size * pick(TONGUES.tall);
    motion[at + TALL] = tall;
    motion[at + WIDE] = tall * TONGUES.slim;
    motion[at + PULL] = burst.gravity ?? 0;
    motion[at + DRAG] = burst.drag ?? 0;
    const look: number = loose * 4;
    looks[look] = color.r;
    looks[look + 1] = color.g;
    looks[look + 2] = color.b;
    looks[look + 3] = random();
    loose += 1;
  };

  const drop = (index: number): void => {
    loose -= 1;
    if (index === loose) return;
    motion.copyWithin(index * MOTION, loose * MOTION, (loose + 1) * MOTION);
    looks.copyWithin(index * 4, loose * 4, (loose + 1) * 4);
  };

  const stepLoose = (dt: number): void => {
    for (let index: number = loose - 1; index >= 0; index -= 1) {
      const at: number = index * MOTION;
      const age: number = (motion[at + AGE] ?? 0) + dt;
      if (age >= (motion[at + LIFE] ?? 0)) {
        drop(index);
        continue;
      }
      motion[at + AGE] = age;
      const slowed: number = Math.exp(-(motion[at + DRAG] ?? 0) * dt);
      motion[at + VX] = (motion[at + VX] ?? 0) * slowed;
      motion[at + VY] = (motion[at + VY] ?? 0) * slowed - (motion[at + PULL] ?? 0) * dt;
      motion[at + VZ] = (motion[at + VZ] ?? 0) * slowed;
      motion[at + X] = (motion[at + X] ?? 0) + (motion[at + VX] ?? 0) * dt;
      motion[at + Y] = (motion[at + Y] ?? 0) + (motion[at + VY] ?? 0) * dt;
      motion[at + Z] = (motion[at + Z] ?? 0) + (motion[at + VZ] ?? 0) * dt;
    }
  };

  const writeLoose = (): void => {
    for (let index: number = 0; index < loose; index += 1) {
      const at: number = index * MOTION;
      const look: number = index * 4;
      const share: number = (motion[at + AGE] ?? 0) / Math.max(TONGUES.shortest, motion[at + LIFE] ?? 0);
      shaped.x = motion[at + X] ?? 0;
      shaped.z = motion[at + Z] ?? 0;
      shaped.y = (motion[at + Y] ?? 0) + liftHere(shaped.x, shaped.z);
      shaped.seed = looks[look + 3] ?? 0;
      shaped.width = (motion[at + WIDE] ?? 0) * looseWidth(share);
      shaped.height = (motion[at + TALL] ?? 0) * looseHeight(share);
      shaped.leanX = (motion[at + VX] ?? 0) * TONGUES.leanPerSpeed;
      shaped.leanZ = (motion[at + VZ] ?? 0) * TONGUES.leanPerSpeed;
      shaped.level = looseLevel(share);
      shaped.wear = looseWear(share);
      write(held + index, shaped, looks[look] ?? 0, looks[look + 1] ?? 0, looks[look + 2] ?? 0);
    }
  };

  return {
    mesh,
    get loose(): number {
      return loose;
    },
    get held(): number {
      return held;
    },
    spray(x: number, y: number, z: number, color: Color, count: number, burst: Partial<BurstOptions>): void {
      for (let due: number = burstCount(count * TONGUES.perSpray, density(), random()); due > 0; due -= 1) throwOne(x, y, z, color, burst);
    },
    hold(tongue: Readonly<Tongue>, color: Color): void {
      if (held >= heldMost) return;
      write(held, tongue, color.r, color.g, color.b);
      held += 1;
    },
    update(dt: number, now: number): void {
      stepLoose(dt);
      writeLoose();
      const count: number = held + loose;
      time.value = now;
      mesh.geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (count > 0) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, count * STRIDE);
        buffer.needsUpdate = true;
      }
      held = 0;
    },
    clear(): void {
      loose = 0;
      held = 0;
      mesh.geometry.instanceCount = 0;
      mesh.visible = false;
    },
  };
}

export function flameTongueKeeper(): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const { mesh } = tongueParts(1);
  mesh.geometry.instanceCount = 1;
  return mesh;
}
