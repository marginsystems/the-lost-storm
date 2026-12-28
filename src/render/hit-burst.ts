import type { IUniform, Object3D } from 'three';
import { BufferAttribute, Color, DoubleSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, NormalBlending, ShaderMaterial } from 'three';
import { CHIP_FACETS, CHIP_FRAGMENT, CHIP_VERTEX } from './chip-facets.ts';
import type { Contact, Mote, MoteKind } from './hit-matter.ts';
import { motesOf } from './hit-matter.ts';
import { SOLID_LIGHT, SOLID_LIGHT_READ } from './solid-light.ts';
import { liftHere } from './terrain-lift.ts';
import { skipRainMirror } from './rain-mirror.ts';

export const HIT_BURST = {
  capacity: 640,
  bounce: 0.34,
  floorGap: 0.03,
  longest: 0.7,
  puffGrow: 1.7,
  puffLean: 1.4,
  flashThin: 0.12,
  flashHeart: 42,
  chipStretch: 0.02,
  dropHead: 0.2,
  dropTail: 0.2,
  order: 10,
  rewindAfter: 600,
  landingSteps: 20,
} as const;

const STRIDE: number = 20;

const LEAST_DRAG: string = '0.0001';

const KINDS: Readonly<Record<MoteKind, number>> = { streak: 0, flash: 1, puff: 2 };
const WATER: number = 3;

const VERTEX: string = `
attribute vec2 corner;
attribute vec4 iFrom;
attribute vec4 iVelocity;
attribute vec4 iLook;
attribute vec4 iTint;
attribute vec4 iMove;
uniform float uTime;
varying vec2 vCorner;
varying vec4 vTint;
varying vec3 vShare;
varying float vChip;
varying vec2 vTurn;
${CHIP_VERTEX}
void main() {
  float age = uTime - iLook.x;
  float share = age / max(iLook.y, 0.0001);
  vCorner = corner;
  vTint = iTint;
  vShare = vec3(clamp(share, 0.0, 1.0), iLook.w, iMove.w);
  vChip = step(iMove.z, ${HIT_BURST.chipStretch.toFixed(3)});
  vTurn = chipTurn(iMove.w, min(age, iVelocity.w));
  if (share < 0.0 || share >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float slowed = exp(-iMove.x * age);
  vec3 place = iFrom.xyz;
  vec3 speed = iVelocity.xyz;
  if (iLook.w != 1.0) {
    float falling = min(age, iVelocity.w);
    float eased = exp(-iMove.x * falling);
    place.xz += iVelocity.xz * (1.0 - slowed) / max(iMove.x, ${LEAST_DRAG});
    place.y += iVelocity.y * (1.0 - eased) / max(iMove.x, ${LEAST_DRAG}) - 0.5 * iMove.y * falling * falling;
    speed = iVelocity.xyz * slowed;
    speed.y = iVelocity.y * eased - iMove.y * falling;
    if (age > iVelocity.w) {
      float since = age - iVelocity.w;
      float up = -speed.y * ${HIT_BURST.bounce.toFixed(2)};
      float rise = up * since - 0.5 * iMove.y * since * since;
      place.y = iFrom.w + max(0.0, rise);
      speed.y = rise > 0.0 ? up - iMove.y * since : 0.0;
    }
  }
  vec4 seen = viewMatrix * vec4(place, 1.0);
  vec2 along = (viewMatrix * vec4(speed, 0.0)).xy;
  float pace = length(along);
  along = pace > 0.0001 ? along / pace : vec2(0.0, 1.0);
  vec2 across = vec2(-along.y, along.x);
  float size = iLook.z;
  vec2 offset;
  float nearer = 0.0;
  if (iLook.w == 0.0 && vChip > 0.5) {
    offset = chipCorner(corner, vTurn, share) * size;
  } else if (iLook.w == 0.0 || iLook.w == ${WATER.toFixed(1)}) {
    float reach = size + min(${HIT_BURST.longest.toFixed(2)}, pace * iMove.z);
    offset = along * (corner.y - 1.0) * reach + across * corner.x * size;
  } else if (iLook.w == 1.0) {
    float grow = size * (0.55 + 0.45 * sqrt(share));
    offset = (along * corner.y + across * corner.x) * grow;
  } else {
    float grow = size * (1.0 + ${HIT_BURST.puffGrow.toFixed(2)} * sqrt(share));
    offset = corner * grow;
    nearer = grow * (0.5 - 0.5 * corner.y) * ${HIT_BURST.puffLean.toFixed(2)};
  }
  seen.xy += offset;
  gl_Position = projectionMatrix * seen;
  vec4 leaned = projectionMatrix * vec4(seen.xy, seen.z + nearer, 1.0);
  gl_Position.z = leaned.z / leaned.w * gl_Position.w;
}
`;

const FRAGMENT: string = `
varying vec2 vCorner;
varying vec4 vTint;
varying vec3 vShare;
varying float vChip;
varying vec2 vTurn;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${CHIP_FRAGMENT}
void main() {
  float share = vShare.x;
  float shape;
  float hot = 0.0;
  vec3 light = vec3(1.0);
  if (vShare.y == 0.0 && vChip > 0.5) {
    float seed = floor(vShare.z * ${CHIP_FACETS.seeds.toFixed(1)} + 0.5);
    shape = chipShape(vCorner, seed);
    light = chipLight(vCorner, vTurn, seed);
  } else if (vShare.y == ${WATER.toFixed(1)}) {
    ${SOLID_LIGHT_READ}
    vec2 p = vCorner;
    float width = 0.74 + 0.26 * p.y;
    float edge = abs(p.x) / width;
    float drop = edge * edge + p.y * p.y;
    float gleam = smoothstep(0.18, 0.9, dot(p, vTurn)) * (1.0 - drop * 0.4);
    light = vec3(0.38) + 0.38 * skyLight + 0.22 * groundLight + gleam * (vec3(0.86) + 0.32 * keyLight);
    shape = (1.0 - smoothstep(0.25, 1.0, drop)) * (1.0 - smoothstep(0.62, 1.0, share));
  } else if (vShare.y == 0.0) {
    float head = vCorner.y * 0.5 + 0.5;
    float round = clamp((head - ${(1 - HIT_BURST.dropHead).toFixed(2)}) / ${HIT_BURST.dropHead.toFixed(2)}, 0.0, 1.0);
    float tail = clamp(head / ${(1 - HIT_BURST.dropHead).toFixed(2)}, 0.0, 1.0);
    float drop = mix(${HIT_BURST.dropTail.toFixed(2)}, 1.0, tail * sqrt(tail)) * sqrt(1.0 - round * round);
    float wide = max(drop, 0.001);
    float side = vCorner.x / wide;
    float ends = smoothstep(0.0, 0.5, head);
    shape = (1.0 - smoothstep(0.35, 1.0, abs(side))) * ends;
    shape *= 1.0 - share * share * share;
    hot = smoothstep(0.55, 0.95, head) * (1.0 - share) * step(vTint.a, 0.01);
  } else if (vShare.y == 1.0) {
    float fade = 1.0 - share;
    float thin = ${HIT_BURST.flashThin.toFixed(2)} * (0.4 + 0.6 * fade);
    float slash = exp(-pow(vCorner.x / thin, 2.0)) * pow(max(0.0, 1.0 - abs(vCorner.y)), 1.6);
    float cross = exp(-pow(vCorner.y / (thin * 0.7), 2.0)) * pow(max(0.0, 1.0 - abs(vCorner.x) * 1.7), 2.0) * 0.6;
    float middle = exp(-dot(vCorner, vCorner) * ${HIT_BURST.flashHeart.toFixed(1)}) * 0.8;
    shape = (slash + cross + middle) * fade * fade;
    hot = clamp(slash + middle, 0.0, 1.0);
  } else {
    float round = 1.0 - smoothstep(0.1, 1.0, length(vCorner));
    float cloud = noise(vCorner * 2.2 + vShare.z) * 0.6 + noise(vCorner * 5.1 - vShare.z) * 0.4;
    shape = round * smoothstep(share * 0.75, share * 0.75 + 0.4, cloud) * (1.0 - share);
    light = dustLight(vTint.a);
  }
  if (shape < 0.003) discard;
  vec3 color = light * mix(vTint.rgb, vec3(max(vTint.r, max(vTint.g, vTint.b))), hot * 0.6);
  gl_FragColor = vec4(color * shape, vTint.a * shape);
}
`;

export interface HitBurst {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  strike(at: Contact, density: number): void;
  scatter(this: void, x: number, z: number, motes: readonly Mote[]): void;
  update(dt: number): void;
  clear(): void;
}

export function heightInAir(mote: Mote, age: number): number {
  const drag: number = Math.max(mote.drag, Number(LEAST_DRAG));
  return mote.y + (mote.vy * (1 - Math.exp(-drag * age))) / drag - 0.5 * mote.gravity * age * age;
}

export function landsAfter(mote: Mote): number {
  if (heightInAir(mote, mote.life) >= HIT_BURST.floorGap) return mote.life;
  let above: number = 0;
  let below: number = mote.life;
  for (let step: number = 0; step < HIT_BURST.landingSteps; step += 1) {
    const middle: number = (above + below) / 2;
    if (heightInAir(mote, middle) >= HIT_BURST.floorGap) above = middle;
    else below = middle;
  }
  return above;
}

interface BurstParts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly data: Float32Array;
  readonly buffer: InstancedInterleavedBuffer;
  readonly time: IUniform<number>;
}

function burstParts(): BurstParts {
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute('corner', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const data: Float32Array = new Float32Array(HIT_BURST.capacity * STRIDE);
  const buffer: InstancedInterleavedBuffer = new InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(DynamicDrawUsage);
  ['iFrom', 'iVelocity', 'iLook', 'iTint', 'iMove'].forEach((name: string, index: number): void => {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, index * 4));
  });
  geometry.instanceCount = 0;
  const time: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: time, ...SOLID_LIGHT }, transparent: true, premultipliedAlpha: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: NormalBlending });
  const mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = HIT_BURST.order;
  return { mesh, data, buffer, time };
}

export function createHitBurst(parent: Object3D, random: () => number = Math.random): HitBurst {
  const { mesh, data, buffer, time } = burstParts();
  mesh.visible = false;
  skipRainMirror(mesh);
  parent.add(mesh);
  const tint: Color = new Color();
  const until: Float64Array = new Float64Array(HIT_BURST.capacity);
  let cursor: number = 0;
  let used: number = 0;
  let last: number = 0;
  let fullUntil: number = 0;

  const findRoom = (): boolean => {
    let soonest: number = Infinity;
    for (let tried: number = 0; tried < HIT_BURST.capacity; tried += 1) {
      const freeAt: number = until[cursor] ?? 0;
      if (freeAt <= time.value) return true;
      if (freeAt < soonest) soonest = freeAt;
      cursor = (cursor + 1) % HIT_BURST.capacity;
    }
    fullUntil = soonest;
    return false;
  };

  const write = (mote: Mote, lift: number): number => {
    tint.set(mote.color).multiplyScalar(mote.glow);
    const landing: number = landsAfter(mote);
    const life: number = mote.water ? landing : mote.life;
    const slot: number = cursor;
    const at: number = slot * STRIDE;
    data[at] = mote.x;
    data[at + 1] = mote.y + lift;
    data[at + 2] = mote.z;
    data[at + 3] = lift + HIT_BURST.floorGap;
    data[at + 4] = mote.vx;
    data[at + 5] = mote.vy;
    data[at + 6] = mote.vz;
    data[at + 7] = landing;
    data[at + 8] = time.value;
    data[at + 9] = life;
    data[at + 10] = mote.size;
    data[at + 11] = mote.water ? WATER : KINDS[mote.kind];
    data[at + 12] = tint.r;
    data[at + 13] = tint.g;
    data[at + 14] = tint.b;
    data[at + 15] = mote.cover;
    data[at + 16] = mote.drag;
    data[at + 17] = mote.gravity;
    data[at + 18] = mote.stretch;
    data[at + 19] = random() * 40;
    until[slot] = time.value + life;
    cursor = (slot + 1) % HIT_BURST.capacity;
    if (slot + 1 > used) used = slot + 1;
    last = Math.max(last, time.value + life);
    return slot;
  };

  const rewind = (): void => {
    data.fill(0);
    until.fill(0);
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, data.length);
    buffer.needsUpdate = true;
    time.value = 0;
    last = 0;
    cursor = 0;
    used = 0;
    fullUntil = 0;
    mesh.geometry.instanceCount = 0;
  };

  const scatter = (x: number, z: number, motes: readonly Mote[]): void => {
    if (motes.length === 0 || time.value < fullUntil) return;
    const lift: number = liftHere(x, z);
    let dirtyFrom: number = HIT_BURST.capacity;
    let dirtyTo: number = 0;
    for (const mote of motes) {
      if (!findRoom()) break;
      const slot: number = write(mote, lift);
      if (slot < dirtyFrom) dirtyFrom = slot;
      if (slot + 1 > dirtyTo) dirtyTo = slot + 1;
    }
    if (dirtyTo <= dirtyFrom) return;
    buffer.addUpdateRange(dirtyFrom * STRIDE, (dirtyTo - dirtyFrom) * STRIDE);
    buffer.needsUpdate = true;
    mesh.geometry.instanceCount = used;
    mesh.visible = true;
  };

  return {
    mesh,
    scatter,
    strike(at: Contact, density: number): void {
      if (time.value < fullUntil) return;
      scatter(at.x, at.z, motesOf(at, density, random));
    },
    update(dt: number): void {
      if (!mesh.visible) return;
      time.value += dt;
      if (time.value < last) return;
      mesh.visible = false;
      used = 0;
      fullUntil = 0;
      mesh.geometry.instanceCount = 0;
      if (time.value > HIT_BURST.rewindAfter) rewind();
    },
    clear(): void {
      mesh.visible = false;
      rewind();
    },
  };
}

export function hitBurstKeeper(): Mesh {
  const { mesh } = burstParts();
  mesh.geometry.instanceCount = 1;
  return mesh;
}
