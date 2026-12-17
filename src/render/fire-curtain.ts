import type { IUniform, Object3D } from 'three';
import { BufferAttribute, Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { VfxFlare } from '../../sim/content/vfx-types.ts';
import { areaOf } from '../../sim/world/areas.ts';
import type { AreaState, GroundLane, World } from '../../sim/world/types.ts';
import { renderBudget } from '../mobile/quality.ts';
import { flareLevel, walled } from './fire-burst.ts';
import { floorUp } from './terrain-lift.ts';

export const CURTAIN = {
  spacing: 0.34,
  cardWidth: 1.1,
  cardHeight: 2.5,
  rows: {
    desktop: [
      { across: -0.62, shift: 0.25, height: 0.72 },
      { across: 0, shift: 0.5, height: 1 },
      { across: 0.62, shift: 0.75, height: 0.72 },
    ],
    mobile: [
      { across: -0.4, shift: 0.3, height: 0.85 },
      { across: 0.4, shift: 0.8, height: 0.85 },
    ],
  },
  sizeJitter: 0.3,
  placeJitter: 0.08,
  join: 0.15,
  joinTurn: -0.3,
  fadeIn: 0.45,
  fadeOut: 1.1,
  grownFrom: 0.8,
  narrowFrom: 0.7,
  strength: 1,
  flareGain: 0.3,
  flareAttack: 0.12,
  flareRelease: 0.45,
  rollScale: 0.5,
  rollDrift: 0.3,
  rollDepth: 0.45,
  scroll: 1.6,
  sway: 0.55,
  shimmerFreq: 15,
  shimmerSpeed: 5.5,
  shimmerSway: 0.12,
  shimmerReach: 0.32,
  emberReach: 0.22,
  emberGlow: 0.6,
  emberDrift: 0.45,
  cover: 0.3,
  shape: {
    scale: 1.9,
    stretch: 0.55,
    depthMix: 0.35,
    bendScale: 0.45,
    bendSpeed: 0.5,
    base: 1.35,
    contrast: 1.5,
    feather: 0.32,
    edgeFrom: 0.1,
    footTo: 0.2,
    topFrom: 0.8,
    cutoff: 0.01,
    innerFrom: 0.3,
    innerTo: 1.4,
    bodyFrom: 0.02,
    bodyTo: 0.85,
    goldFrom: 0.45,
    goldTo: 0.9,
    heartFrom: 0.8,
    heartShare: 0.75,
    coalScale: 4.5,
    coalFrom: 0.5,
    coalTo: 0.9,
  },
  rollTurn: 0.6,
  cardAlpha: 0.3,
  crimson: [0.42, 0.045, 0.01],
  orange: [1.0, 0.27, 0.03],
  gold: [1.4, 0.66, 0.11],
  heart: [1.75, 1.2, 0.36],
  tintShare: 0.35,
  capacity: 256,
  renderOrder: 3,
  octaves: { desktop: 3, mobile: 2 },
  hashSalt: [127.1, 311.7, 74.7, 43758.5453],
} as const;

const STATIC_FLOATS: number = 9;
const LIFE_FLOATS: number = 2;
const QUAD: Float32Array = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]);
const QUAD_INDEX: readonly number[] = [0, 1, 2, 2, 1, 3];

function glsl(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : `${value}`;
}

function glslColour(rgb: readonly [number, number, number]): string {
  return `vec3(${rgb.map(glsl).join(', ')})`;
}

const NOISE: string = `
float curtainHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float curtainNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(curtainHash(i), curtainHash(i + vec2(1.0, 0.0)), u.x), mix(curtainHash(i + vec2(0.0, 1.0)), curtainHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const VERTEX: string = `
attribute vec3 aRoot;
attribute vec3 aShape;
attribute vec3 aColor;
attribute vec2 aLife;
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vLook;
varying vec3 vFlow;
${NOISE}
void main() {
  float level = aLife.x;
  float roll = curtainNoise(aRoot.xz * ${glsl(CURTAIN.rollScale)} + vec2(uTime * ${glsl(CURTAIN.rollDrift)}, -uTime * ${glsl(CURTAIN.rollDrift * CURTAIN.rollTurn)}));
  float grow = mix(${glsl(CURTAIN.grownFrom)}, 1.0, level);
  float height = aShape.y * mix(${glsl(1 - CURTAIN.rollDepth)}, 1.0, roll) * grow;
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float wide = aShape.x * mix(${glsl(CURTAIN.narrowFrom)}, 1.0, level);
  vec3 at = aRoot + right * (position.x * wide * 0.5) + vec3(0.0, position.y * height, 0.0);
  vUv = position.xy;
  vColor = aColor;
  vLook = vec3(aShape.z, level, aLife.y);
  vFlow = vec3(dot(at.xz, right.xz), at.y, dot(at.xz, vec2(-right.z, right.x)));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at, 1.0);
}
`;

const FRAGMENT: string = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vLook;
varying vec3 vFlow;
${NOISE}
float curtainFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    sum += amp * curtainNoise(p);
    norm += amp;
    p = p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return sum / norm;
}
void main() {
  float level = vLook.y;
  float flare = vLook.z;
  if (level < 0.003) discard;
  vec3 crimson = ${glslColour(CURTAIN.crimson)};
  vec3 orange = mix(${glslColour(CURTAIN.orange)}, vColor * ${glsl(CURTAIN.orange[0])}, ${glsl(CURTAIN.tintShare)});
  vec3 gold = ${glslColour(CURTAIN.gold)};
  vec3 heart = ${glslColour(CURTAIN.heart)};
  float h = vUv.y;
  float rise = uTime * ${glsl(CURTAIN.scroll)};
  vec2 flow = vec2(vFlow.x + vFlow.z * ${glsl(CURTAIN.shape.depthMix)}, vFlow.y * ${glsl(CURTAIN.shape.stretch)}) * ${glsl(CURTAIN.shape.scale)};
  float shimmer = (curtainNoise(vec2(h * ${glsl(CURTAIN.shimmerFreq)} - uTime * ${glsl(CURTAIN.shimmerSpeed)}, flow.x)) - 0.5) * ${glsl(CURTAIN.shimmerSway)} * (1.0 - smoothstep(0.0, ${glsl(CURTAIN.shimmerReach)}, h));
  float bend = curtainNoise(flow * ${glsl(CURTAIN.shape.bendScale)} + vec2(0.0, -uTime * ${glsl(CURTAIN.shape.bendSpeed)}));
  float n = curtainFbm(vec2(flow.x + (bend - 0.5) * ${glsl(CURTAIN.sway)} * (h + 0.3) + shimmer, flow.y - rise));
  float envelope = (1.0 - smoothstep(${glsl(CURTAIN.shape.edgeFrom)}, 1.0, abs(vUv.x))) * (1.0 - smoothstep(${glsl(CURTAIN.shape.topFrom)}, 1.0, h)) * smoothstep(0.0, ${glsl(CURTAIN.shape.footTo)}, h + (bend - 0.5) * ${glsl(CURTAIN.shape.footTo)});
  float shape = (1.0 - h) * ${glsl(CURTAIN.shape.base)} + (n - 0.5) * ${glsl(CURTAIN.shape.contrast)};
  float density = smoothstep(0.0, ${glsl(CURTAIN.shape.feather)}, shape) * envelope;
  if (density < ${glsl(CURTAIN.shape.cutoff)}) discard;
  float inner = smoothstep(${glsl(CURTAIN.shape.innerFrom)}, ${glsl(CURTAIN.shape.innerTo)}, shape) * envelope;
  float coal = smoothstep(${glsl(CURTAIN.shape.coalFrom)}, ${glsl(CURTAIN.shape.coalTo)}, curtainNoise(vec2(flow.x * ${glsl(CURTAIN.shape.coalScale)}, vFlow.z * ${glsl(CURTAIN.shape.coalScale)} - uTime * ${glsl(CURTAIN.emberDrift)})));
  float ember = (1.0 - smoothstep(0.0, ${glsl(CURTAIN.emberReach)}, h)) * envelope * coal;
  inner = max(inner, ember * ${glsl(CURTAIN.emberGlow)});
  vec3 rgb = mix(crimson, orange, smoothstep(${glsl(CURTAIN.shape.bodyFrom)}, ${glsl(CURTAIN.shape.bodyTo)}, density));
  rgb = mix(rgb, gold, smoothstep(${glsl(CURTAIN.shape.goldFrom)}, ${glsl(CURTAIN.shape.goldTo)}, inner));
  rgb = mix(rgb, heart, smoothstep(${glsl(CURTAIN.shape.heartFrom)}, 1.0, inner) * ${glsl(CURTAIN.shape.heartShare)});
  float a = density * ${glsl(CURTAIN.cardAlpha)} * level * (1.0 + flare * ${glsl(CURTAIN.flareGain)});
  gl_FragColor = vec4(rgb * a, min(1.0, a * ${glsl(CURTAIN.cover)}));
}
`;

export interface CurtainPiece {
  readonly start: ReadonlyVec2;
  readonly heading: ReadonlyVec2;
  readonly entry: ReadonlyVec2;
  readonly reach: number;
  readonly radius: number;
}

export interface CurtainPost {
  readonly x: number;
  readonly z: number;
  readonly tangent: ReadonlyVec2;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
}

export interface CurtainRow {
  readonly across: number;
  readonly shift: number;
  readonly height: number;
}

interface Curtain {
  readonly areaId: number;
  readonly ownerId: number;
  readonly skill: string;
  readonly end: ReadonlyVec2;
  readonly heading: ReadonlyVec2;
  readonly posts: Float32Array;
  readonly count: number;
  readonly flares: readonly VfxFlare[];
  age: number;
  left: number;
  flare: number;
  live: boolean;
}

export interface FireCurtains {
  update(dt: number, world: World): void;
  count(): number;
  clear(): void;
}

function unit(x: number, z: number): ReadonlyVec2 | null {
  const size: number = Math.hypot(x, z);
  return size === 0 ? null : { x: x / size, z: z / size };
}

function hash(x: number, z: number, salt: number): number {
  const value: number = Math.sin(x * CURTAIN.hashSalt[0] + z * CURTAIN.hashSalt[1] + salt * CURTAIN.hashSalt[2]) * CURTAIN.hashSalt[3];
  return value - Math.floor(value);
}

export function curtainPiece(lane: GroundLane, radius: number, before: ReadonlyVec2 | null): CurtainPiece | null {
  const heading: ReadonlyVec2 | null = unit(lane.toward.x, lane.toward.z);
  if (heading === null || lane.reach <= 0) return null;
  const turn: number = before === null ? -1 : before.x * heading.x + before.z * heading.z;
  const entry: ReadonlyVec2 = before !== null && turn > CURTAIN.joinTurn ? before : heading;
  return { start: { x: lane.pos.x, z: lane.pos.z }, heading, entry, reach: lane.reach, radius };
}

export function pieceEnd(piece: CurtainPiece): ReadonlyVec2 {
  return { x: piece.start.x + piece.heading.x * piece.reach, z: piece.start.z + piece.heading.z * piece.reach };
}

export function piecePoint(piece: CurtainPiece, t: number): ReadonlyVec2 {
  const end: ReadonlyVec2 = pieceEnd(piece);
  const t2: number = t * t;
  const t3: number = t2 * t;
  const a: number = 2 * t3 - 3 * t2 + 1;
  const b: number = (t3 - 2 * t2 + t) * piece.reach;
  const c: number = -2 * t3 + 3 * t2;
  const d: number = (t3 - t2) * piece.reach;
  return {
    x: a * piece.start.x + b * piece.entry.x + c * end.x + d * piece.heading.x,
    z: a * piece.start.z + b * piece.entry.z + c * end.z + d * piece.heading.z,
  };
}

export function pieceTangent(piece: CurtainPiece, t: number): ReadonlyVec2 {
  const end: ReadonlyVec2 = pieceEnd(piece);
  const t2: number = t * t;
  const a: number = 6 * t2 - 6 * t;
  const b: number = (3 * t2 - 4 * t + 1) * piece.reach;
  const c: number = -6 * t2 + 6 * t;
  const d: number = (3 * t2 - 2 * t) * piece.reach;
  const x: number = a * piece.start.x + b * piece.entry.x + c * end.x + d * piece.heading.x;
  const z: number = a * piece.start.z + b * piece.entry.z + c * end.z + d * piece.heading.z;
  return unit(x, z) ?? piece.heading;
}

export function curtainRows(): readonly CurtainRow[] {
  return CURTAIN.rows[renderBudget().name];
}

export function curtainPosts(piece: CurtainPiece, rows: readonly CurtainRow[]): CurtainPost[] {
  const steps: number = Math.max(1, Math.round(piece.reach / CURTAIN.spacing));
  const posts: CurtainPost[] = [];
  for (let step: number = 0; step < steps; step += 1) {
    rows.forEach((row: CurtainRow, index: number): void => {
      const t: number = (step + row.shift) / steps;
      const at: ReadonlyVec2 = piecePoint(piece, t);
      const tangent: ReadonlyVec2 = pieceTangent(piece, t);
      const wobble: number = (hash(at.x, at.z, index) - 0.5) * 2 * CURTAIN.placeJitter;
      const side: number = row.across * piece.radius + wobble;
      const x: number = at.x - tangent.z * side;
      const z: number = at.z + tangent.x * side;
      const size: number = 1 - CURTAIN.sizeJitter * hash(x, z, index + rows.length);
      posts.push({ x, z, tangent, width: CURTAIN.cardWidth, height: CURTAIN.cardHeight * row.height * size, seed: hash(z, x, index) * 10 });
    });
  }
  return posts;
}

function ease(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function curtainFade(age: number, left: number): number {
  if (age <= 0 || left <= 0) return 0;
  return ease(age / CURTAIN.fadeIn) * ease(left / CURTAIN.fadeOut);
}

export function curtainLevel(age: number, left: number): number {
  return CURTAIN.strength * curtainFade(age, left);
}

export function followFlare(held: number, target: number, dt: number): number {
  const time: number = target > held ? CURTAIN.flareAttack : CURTAIN.flareRelease;
  return held + (target - held) * (1 - Math.exp(-dt / time));
}

function packPosts(posts: readonly CurtainPost[], color: Color): Float32Array {
  const packed: Float32Array = new Float32Array(posts.length * STATIC_FLOATS);
  posts.forEach((post: CurtainPost, index: number): void => {
    const at: number = index * STATIC_FLOATS;
    packed.set([post.x, floorUp(post.x, 0, post.z), post.z, post.width, post.height, post.seed, color.r, color.g, color.b], at);
  });
  return packed;
}

interface CurtainUniforms {
  readonly [name: string]: IUniform<number>;
  readonly uTime: IUniform<number>;
}

function curtainMaterial(uniforms: CurtainUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    defines: { OCTAVES: CURTAIN.octaves[renderBudget().name] },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    forceSinglePass: true,
    fog: false,
  });
}

interface CurtainBuffers {
  readonly geometry: InstancedBufferGeometry;
  readonly root: InstancedBufferAttribute;
  readonly shape: InstancedBufferAttribute;
  readonly color: InstancedBufferAttribute;
  readonly life: InstancedBufferAttribute;
  readonly capacity: number;
}

function curtainBuffers(capacity: number): CurtainBuffers {
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setIndex([...QUAD_INDEX]);
  geometry.setAttribute('position', new BufferAttribute(QUAD, 3));
  const root: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const shape: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const color: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const life: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(capacity * LIFE_FLOATS), LIFE_FLOATS);
  life.setUsage(DynamicDrawUsage);
  geometry.setAttribute('aRoot', root);
  geometry.setAttribute('aShape', shape);
  geometry.setAttribute('aColor', color);
  geometry.setAttribute('aLife', life);
  geometry.instanceCount = 0;
  return { geometry, root, shape, color, life, capacity };
}

function writeStatic(buffers: CurtainBuffers, posts: Float32Array, from: number, count: number): void {
  for (let index: number = 0; index < count; index += 1) {
    const at: number = index * STATIC_FLOATS;
    const slot: number = from + index;
    buffers.root.setXYZ(slot, posts[at] ?? 0, posts[at + 1] ?? 0, posts[at + 2] ?? 0);
    buffers.shape.setXYZ(slot, posts[at + 3] ?? 0, posts[at + 4] ?? 0, posts[at + 5] ?? 0);
    buffers.color.setXYZ(slot, posts[at + 6] ?? 0, posts[at + 7] ?? 0, posts[at + 8] ?? 0);
  }
}

function curtainMesh(buffers: CurtainBuffers, material: ShaderMaterial): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> = new Mesh(buffers.geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = CURTAIN.renderOrder;
  return mesh;
}

export function fireCurtainKeeper(color: Color): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const buffers: CurtainBuffers = curtainBuffers(1);
  writeStatic(buffers, packPosts([{ x: 0, z: 0, tangent: { x: 1, z: 0 }, width: 1, height: 1, seed: 0 }], color), 0, 1);
  buffers.geometry.instanceCount = 1;
  return curtainMesh(buffers, curtainMaterial({ uTime: { value: 0 } }));
}

function predecessor(curtains: ReadonlyMap<number, Curtain>, area: AreaState): ReadonlyVec2 | null {
  for (const held of curtains.values()) {
    if (held.ownerId !== area.ownerId || held.skill !== area.skill.id) continue;
    if (Math.hypot(held.end.x - area.pos.x, held.end.z - area.pos.z) <= CURTAIN.join) return held.heading;
  }
  return null;
}

export function createFireCurtains(parent: Object3D): FireCurtains {
  const curtains: Map<number, Curtain> = new Map<number, Curtain>();
  const uniforms: CurtainUniforms = { uTime: { value: 0 } };
  const material: ShaderMaterial = curtainMaterial(uniforms);
  let buffers: CurtainBuffers = curtainBuffers(CURTAIN.capacity);
  let mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> = curtainMesh(buffers, material);
  let shown: boolean = false;
  let dirty: boolean = false;

  const raise = (area: AreaState): void => {
    const radius: number = areaOf(area.skill)?.radius ?? 0;
    const piece: CurtainPiece | null = curtainPiece(area, radius, predecessor(curtains, area));
    if (piece === null) return;
    const posts: CurtainPost[] = curtainPosts(piece, curtainRows());
    curtains.set(area.id, { areaId: area.id, ownerId: area.ownerId, skill: area.skill.id, end: pieceEnd(piece), heading: piece.heading, posts: packPosts(posts, new Color(area.skill.vfx.color)), count: posts.length, flares: area.skill.vfx.burn?.flares ?? [], age: 0, left: area.timeLeft, flare: 0, live: true });
    dirty = true;
  };

  const repack = (): void => {
    let total: number = 0;
    for (const curtain of curtains.values()) total += curtain.count;
    if (total > buffers.capacity) {
      let capacity: number = buffers.capacity;
      while (capacity < total) capacity *= 2;
      const grown: CurtainBuffers = curtainBuffers(capacity);
      mesh.removeFromParent();
      buffers.geometry.dispose();
      buffers = grown;
      mesh = curtainMesh(buffers, material);
      shown = false;
    }
    let from: number = 0;
    for (const curtain of curtains.values()) {
      writeStatic(buffers, curtain.posts, from, curtain.count);
      from += curtain.count;
    }
    buffers.geometry.instanceCount = total;
    buffers.root.needsUpdate = true;
    buffers.shape.needsUpdate = true;
    buffers.color.needsUpdate = true;
    dirty = false;
  };

  const show = (visible: boolean): void => {
    if (visible === shown) return;
    if (visible) parent.add(mesh);
    else mesh.removeFromParent();
    shown = visible;
  };

  return {
    update(dt: number, world: World): void {
      for (const curtain of curtains.values()) curtain.live = false;
      for (const area of world.areas) {
        if (area.timeLeft <= 0) continue;
        const held: Curtain | undefined = curtains.get(area.id);
        if (held !== undefined) {
          held.left = area.timeLeft;
          held.live = true;
          continue;
        }
        if (walled(area.skill)) raise(area);
      }
      for (const [id, curtain] of curtains) {
        curtain.age += dt;
        if (!curtain.live) curtain.left = Math.min(curtain.left, CURTAIN.fadeOut) - dt;
        if (curtain.left <= 0) {
          curtains.delete(id);
          dirty = true;
        }
      }
      if (dirty) repack();
      uniforms.uTime.value = world.time;
      let from: number = 0;
      for (const curtain of curtains.values()) {
        curtain.flare = followFlare(curtain.flare, flareLevel(curtain.flares, curtain.age), dt);
        const level: number = curtainLevel(curtain.age, curtain.left);
        for (let index: number = 0; index < curtain.count; index += 1) buffers.life.setXY(from + index, level, curtain.flare);
        from += curtain.count;
      }
      buffers.life.needsUpdate = from > 0;
      show(from > 0);
    },
    count(): number {
      return curtains.size;
    },
    clear(): void {
      curtains.clear();
      buffers.geometry.instanceCount = 0;
      show(false);
    },
  };
}
