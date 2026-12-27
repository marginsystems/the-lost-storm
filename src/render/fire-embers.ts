import type { IUniform, Object3D } from 'three';
import { AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { renderBudget } from '../mobile/quality.ts';
import { EMBERS } from './embers.ts';
import { glsl } from './glsl.ts';
import type { BurstOptions, Range } from './particles.ts';
import { burstCount } from './particles.ts';
import type { Spray } from './spark-spray.ts';
import { liftHere } from './terrain-lift.ts';
import { skipRainMirror } from './rain-mirror.ts';

export const FIRE_EMBERS = {
  most: { desktop: 480, mobile: 120 },
  renderOrder: 9,
  slender: 0.07,
  thinnest: 0.006,
  thickest: 0.02,
  leastGirth: 0.0006,
  leastDrag: 0.05,
  waver: 0.13,
  waverRate: 4.2,
  waverSkew: 0.83,
  trail: 0.14,
  longest: 0.36,
  halo: 4,
  haloGain: 0.12,
  tip: 0.15,
  riseIn: 0.05,
  fadeFrom: 0.7,
  cooling: 0.95,
  flicker: 0.25,
  flickerRate: 11,
  glow: 3.4,
  rewindAfter: 600,
  sight: 32,
} as const;

export const EMBER_FLIGHT = { speed: { min: 0.2, max: 1.1 }, lift: { min: 1, max: 2.8 }, life: { min: 0.8, max: 1.7 }, size: { min: 0.08, max: 0.2 }, gravity: -0.65, drag: 0.9, dirX: 0, dirZ: 1, spread: Math.PI * 2, jitter: 0.5 } as const;

const STRIDE: number = 12;
const BIRTH: number = 3;
const CORNERS: Float32Array = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]);
const INDEX: readonly number[] = [0, 1, 2, 2, 1, 3];

function shade(hex: string): string {
  const { r, g, b }: Color = new Color(hex);
  return `vec3(${glsl(r)}, ${glsl(g)}, ${glsl(b)})`;
}

export const EMBER_VERTEX: string = `
attribute vec4 iFrom;
attribute vec4 iThrow;
attribute vec4 iLook;
uniform float uTime;
varying vec2 vSpot;
varying float vReach;
varying float vHeat;
varying float vLight;
void main() {
  float age = uTime - iFrom.w;
  float share = age / max(iThrow.w, 0.0001);
  vSpot = position.xy;
  vReach = 1.0;
  vHeat = 0.0;
  vLight = 0.0;
  if (share < 0.0 || share >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float drag = max(iLook.y, ${glsl(FIRE_EMBERS.leastDrag)});
  float slowed = exp(-drag * age);
  float glide = (1.0 - slowed) / drag;
  vec3 air = vec3(0.0, iLook.z, 0.0);
  float turn = iLook.w * 6.2832;
  float rate = ${glsl(FIRE_EMBERS.waverRate)} * (0.7 + 0.6 * fract(iLook.w * 7.31));
  float swing = turn + age * rate;
  float sweep = turn + age * rate * ${glsl(FIRE_EMBERS.waverSkew)};
  float loose = ${glsl(FIRE_EMBERS.waver)} * (1.0 - slowed);
  vec3 waver = vec3(sin(swing) - sin(turn), 0.0, cos(sweep) - cos(turn)) * loose;
  vec3 veer = vec3(cos(swing), 0.0, -sin(sweep) * ${glsl(FIRE_EMBERS.waverSkew)}) * rate * loose;
  vec3 at = iFrom.xyz + iThrow.xyz * glide + air * (age - glide) + waver;
  vec3 speed = iThrow.xyz * slowed + air * (1.0 - slowed) + veer;
  vec4 seen = viewMatrix * modelMatrix * vec4(at, 1.0);
  vec2 way = (viewMatrix * vec4(speed, 0.0)).xy;
  float pace = length(way);
  way = pace > 0.0001 ? way / pace : vec2(0.0, 1.0);
  float girth = max(iLook.x, -seen.z * ${glsl(FIRE_EMBERS.leastGirth)});
  float tail = min(${glsl(FIRE_EMBERS.longest)}, pace * ${glsl(FIRE_EMBERS.trail)});
  float across = position.x * ${glsl(FIRE_EMBERS.halo)};
  float along = mix(-tail / girth - ${glsl(FIRE_EMBERS.halo)}, ${glsl(FIRE_EMBERS.halo)}, position.y);
  vSpot = vec2(across, along);
  vReach = max(tail / girth, 0.001);
  float flicker = 1.0 - ${glsl(FIRE_EMBERS.flicker)} * (0.5 + 0.5 * sin(age * ${glsl(FIRE_EMBERS.flickerRate)} + turn * 5.0));
  vHeat = clamp(1.0 - share * ${glsl(FIRE_EMBERS.cooling)}, 0.0, 1.0) * flicker;
  vLight = smoothstep(0.0, ${glsl(FIRE_EMBERS.riseIn)}, share) * (1.0 - smoothstep(${glsl(FIRE_EMBERS.fadeFrom)}, 1.0, share)) * flicker;
  seen.xy += (way * along + vec2(way.y, -way.x) * across) * girth;
  gl_Position = projectionMatrix * seen;
}
`;

export const EMBER_FRAGMENT: string = `
varying vec2 vSpot;
varying float vReach;
varying float vHeat;
varying float vLight;
void main() {
  float back = clamp(-vSpot.y / vReach, 0.0, 1.0);
  float away = length(vec2(vSpot.x, vSpot.y - clamp(vSpot.y, -vReach, 0.0)));
  float wide = mix(1.0, ${glsl(FIRE_EMBERS.tip)}, back);
  float body = (1.0 - smoothstep(wide * 0.35, wide, away)) * (1.0 - back) * (1.0 - back);
  float ring = clamp(1.0 - length(vSpot) / ${glsl(FIRE_EMBERS.halo)}, 0.0, 1.0);
  float light = (body + ring * ring * ${glsl(FIRE_EMBERS.haloGain)}) * vLight;
  if (light < 0.004) discard;
  float heat = vHeat * (0.4 + 0.6 * (1.0 - back));
  vec3 tone = mix(${shade(EMBERS.cold)}, ${shade(EMBERS.color)}, smoothstep(0.0, 0.5, heat));
  tone = mix(tone, ${shade(EMBERS.hot)}, smoothstep(0.55, 1.0, heat) * body);
  gl_FragColor = vec4(tone * ${glsl(FIRE_EMBERS.glow)} * light, light);
}
`;

export interface FireEmbers {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly spray: Spray;
  readonly flying: number;
  update(dt: number, eye?: ReadonlyVec2): void;
  clear(): void;
}

interface EmberParts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly data: Float32Array;
  readonly buffer: InstancedInterleavedBuffer;
  readonly time: IUniform<number>;
}

export function emberGirth(size: number): number {
  return Math.min(FIRE_EMBERS.thickest, Math.max(FIRE_EMBERS.thinnest, size * FIRE_EMBERS.slender));
}

export function emberRise(gravity: number, drag: number): number {
  return -gravity / Math.max(FIRE_EMBERS.leastDrag, drag);
}

function emberParts(capacity: number): EmberParts {
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(CORNERS, 3));
  geometry.setIndex([...INDEX]);
  const data: Float32Array = new Float32Array(capacity * STRIDE);
  const buffer: InstancedInterleavedBuffer = new InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(DynamicDrawUsage);
  ['iFrom', 'iThrow', 'iLook'].forEach((name: string, index: number): void => {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, index * 4));
  });
  geometry.instanceCount = 0;
  const time: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: EMBER_VERTEX,
    fragmentShader: EMBER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  const mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = FIRE_EMBERS.renderOrder;
  return { mesh, data, buffer, time };
}

export function createFireEmbers(parent: Object3D, density: () => number = (): number => 1, random: () => number = Math.random): FireEmbers {
  const most: number = FIRE_EMBERS.most[renderBudget().name];
  const { mesh, data, buffer, time } = emberParts(most);
  mesh.visible = false;
  skipRainMirror(mesh);
  parent.add(mesh);
  const until: Float64Array = new Float64Array(most);
  let cursor: number = 0;
  let used: number = 0;
  let last: number = 0;
  let fullUntil: number = 0;
  let dirtyFrom: number = most;
  let dirtyTo: number = 0;
  let eyeX: number | null = null;
  let eyeZ: number = 0;

  const pick = (range: Range): number => range.min + (range.max - range.min) * random();

  const freePlace = (): number => {
    let soonest: number = Infinity;
    for (let tried: number = 0; tried < most; tried += 1) {
      const place: number = (cursor + tried) % most;
      const freeAt: number = until[place] ?? 0;
      if (freeAt > time.value) {
        if (freeAt < soonest) soonest = freeAt;
        continue;
      }
      cursor = (place + 1) % most;
      return place;
    }
    fullUntil = soonest;
    return -1;
  };

  const unseen = (x: number, z: number): boolean => eyeX !== null && Math.hypot(x - eyeX, z - eyeZ) > FIRE_EMBERS.sight;

  const touch = (place: number): void => {
    dirtyFrom = Math.min(dirtyFrom, place);
    dirtyTo = Math.max(dirtyTo, place + 1);
  };

  const rest = (): void => {
    mesh.visible = false;
    mesh.geometry.instanceCount = 0;
    until.fill(0);
    time.value = 0;
    cursor = 0;
    used = 0;
    last = 0;
    fullUntil = 0;
    dirtyFrom = most;
    dirtyTo = 0;
  };

  const rewind = (): void => {
    const by: number = time.value;
    for (let place: number = 0; place < used; place += 1) {
      const at: number = place * STRIDE + BIRTH;
      data[at] = (data[at] ?? 0) - by;
      until[place] = (until[place] ?? 0) - by;
    }
    last -= by;
    if (fullUntil > 0) fullUntil = Math.max(0, fullUntil - by);
    time.value = 0;
    touch(0);
    touch(used - 1);
  };

  const throwOne = (x: number, y: number, z: number, burst: Partial<BurstOptions>): boolean => {
    const place: number = freePlace();
    if (place < 0) return false;
    const at: number = place * STRIDE;
    const jitter: number = burst.jitter ?? EMBER_FLIGHT.jitter;
    const angle: number = Math.atan2(burst.dirX ?? EMBER_FLIGHT.dirX, burst.dirZ ?? EMBER_FLIGHT.dirZ) + (random() - 0.5) * (burst.spread ?? EMBER_FLIGHT.spread);
    const speed: number = pick(burst.speed ?? EMBER_FLIGHT.speed);
    const life: number = pick(burst.life ?? EMBER_FLIGHT.life);
    const drag: number = burst.drag ?? EMBER_FLIGHT.drag;
    data[at] = x + (random() - 0.5) * jitter;
    data[at + 1] = y + (random() - 0.5) * jitter;
    data[at + 2] = z + (random() - 0.5) * jitter;
    data[at + BIRTH] = time.value;
    data[at + 4] = Math.sin(angle) * speed;
    data[at + 5] = pick(burst.lift ?? EMBER_FLIGHT.lift);
    data[at + 6] = Math.cos(angle) * speed;
    data[at + 7] = life;
    data[at + 8] = emberGirth(pick(burst.size ?? EMBER_FLIGHT.size));
    data[at + 9] = drag;
    data[at + 10] = emberRise(burst.gravity ?? EMBER_FLIGHT.gravity, drag);
    data[at + 11] = random();
    until[place] = time.value + life;
    last = Math.max(last, time.value + life);
    used = Math.max(used, place + 1);
    touch(place);
    return true;
  };

  return {
    mesh,
    get flying(): number {
      let count: number = 0;
      for (let place: number = 0; place < used; place += 1) if ((until[place] ?? 0) > time.value) count += 1;
      return count;
    },
    spray(x: number, y: number, z: number, _color: Color, count: number, burst: Partial<BurstOptions>): void {
      if (time.value < fullUntil || unseen(x, z)) return;
      const due: number = burstCount(count, density(), random());
      if (due === 0) return;
      const floor: number = y + liftHere(x, z);
      for (let thrown: number = 0; thrown < due; thrown += 1) if (!throwOne(x, floor, z, burst)) return;
    },
    update(dt: number, eye?: ReadonlyVec2): void {
      if (eye !== undefined) {
        eyeX = eye.x;
        eyeZ = eye.z;
      }
      if (used === 0) return;
      time.value += dt;
      if (time.value >= last) {
        rest();
        return;
      }
      if (time.value > FIRE_EMBERS.rewindAfter) rewind();
      mesh.visible = true;
      mesh.geometry.instanceCount = used;
      if (dirtyTo <= dirtyFrom) return;
      buffer.addUpdateRange(dirtyFrom * STRIDE, (dirtyTo - dirtyFrom) * STRIDE);
      buffer.needsUpdate = true;
      dirtyFrom = most;
      dirtyTo = 0;
    },
    clear: rest,
  };
}

export function fireEmberKeeper(): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const { mesh } = emberParts(1);
  mesh.geometry.instanceCount = 1;
  return mesh;
}
