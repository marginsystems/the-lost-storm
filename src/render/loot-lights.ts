import type { IUniform, Object3D } from 'three';
import { Color, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from 'three';
import type { Surge } from './light-surge.ts';
import { CALM_SURGE, surgeAt } from './light-surge.ts';
import { BOLT_FRAGMENT, FLOOR_VERTEX, GLINT_FRAGMENT, GLINT_VERTEX, POOL_FRAGMENT, SHAFT_FRAGMENT, SHAFT_VERTEX, STANDING_VERTEX } from './loot-light-shaders.ts';
import type { Presence } from './shaft-motion.ts';
import { unwarm } from './warm-up.ts';
import { crowdShare, hidden, settle } from './shaft-motion.ts';

export const LOOT_LIGHT = {
  capacity: 128,
  renderOrder: 16,
  poolLift: 0.03,
  surgeIn: 14,
  glint: { width: 0, height: 0, glow: 0, shade: 0, core: 0, pool: 0, poolGlow: 0, poolShade: 0, glint: 0.5, glintGlow: 1.15, steady: 0 },
  glow: { width: 1.1, height: 1.7, glow: 0.85, shade: 0.12, core: 0, pool: 1.9, poolGlow: 0.5, poolShade: 0.1, glint: 0.62, glintGlow: 1.5, steady: 0 },
  shaft: { width: 1.3, height: 4.4, heightPerStep: 1.5, glow: 1.15, glowPerStep: 0.35, shade: 0.5, core: 1, pool: 2.1, poolPerStep: 0.6, poolGlow: 0.42, poolShade: 0.24, glint: 1.1, glintPerStep: 0.5, glintGlow: 1.35, steady: 1 },
  bolt: { color: '#d4e3ff', width: 0.9, height: 2.8, glow: 1.2, shade: 0.6, pool: 2.8, poolGlow: 0.24, poolShade: 0.1 },
} as const;

export type LightKind = 'glint' | 'glow' | 'shaft' | 'bolt';

export interface LootLight {
  place(x: number, floor: number, z: number): void;
  show(on: boolean): void;
  release(): void;
}

export interface LootLights {
  readonly meshes: readonly Object3D[];
  add(kind: LightKind, color: string, step: number, seed: number): LootLight;
  update(time: number, dt: number): void;
  clear(): void;
  standIns(): Object3D[];
}

interface Look {
  readonly glow: number;
  readonly shade: number;
  readonly width: number;
  readonly height: number;
  readonly core: number;
  readonly pool: number;
  readonly poolGlow: number;
  readonly poolShade: number;
  readonly glint: number;
  readonly glintGlow: number;
  readonly steady: number;
}

interface Lit {
  readonly kind: LightKind;
  readonly look: Look;
  readonly tint: Color;
  readonly seed: number;
  readonly presence: Presence;
  x: number;
  floor: number;
  z: number;
  target: number;
  waited: boolean;
  surging: number | null;
  released: boolean;
}

interface Batch {
  readonly mesh: InstancedMesh;
  readonly matrices: Float32Array;
  readonly tint: InstancedBufferAttribute;
  readonly glow: InstancedBufferAttribute;
  readonly shade: InstancedBufferAttribute;
  readonly seed: InstancedBufferAttribute;
  readonly size: InstancedBufferAttribute;
  count: number;
}

const BLEND = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;

function lookOf(kind: LightKind, step: number): Look {
  switch (kind) {
    case 'bolt':
      return { ...LOOT_LIGHT.bolt, core: 1, glint: 0, glintGlow: 0, steady: 0 };
    case 'glint':
      return LOOT_LIGHT.glint;
    case 'glow':
      return LOOT_LIGHT.glow;
    case 'shaft':
      break;
  }
  const shaft = LOOT_LIGHT.shaft;
  return { ...shaft, glow: shaft.glow + shaft.glowPerStep * step, height: shaft.height + shaft.heightPerStep * step, pool: shaft.pool + shaft.poolPerStep * step, glint: shaft.glint + shaft.glintPerStep * step };
}

function attribute(size: number): InstancedBufferAttribute {
  const made: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(LOOT_LIGHT.capacity * size), size);
  made.setUsage(DynamicDrawUsage);
  return made;
}

function batch(geometry: PlaneGeometry, material: ShaderMaterial): Batch {
  const own: PlaneGeometry = geometry.clone();
  const matrices: Float32Array = new Float32Array(LOOT_LIGHT.capacity * 16);
  for (let index: number = 0; index < LOOT_LIGHT.capacity; index += 1) for (const diagonal of [0, 5, 10, 15]) matrices[index * 16 + diagonal] = 1;
  const made: Batch = { mesh: new InstancedMesh(own, material, LOOT_LIGHT.capacity), matrices, tint: attribute(3), glow: attribute(1), shade: attribute(1), seed: attribute(1), size: attribute(3), count: 0 };
  own.setAttribute('aTint', made.tint);
  own.setAttribute('aGlow', made.glow);
  own.setAttribute('aShade', made.shade);
  own.setAttribute('aSeed', made.seed);
  own.setAttribute('aSize', made.size);
  made.mesh.instanceMatrix = new InstancedBufferAttribute(matrices, 16);
  made.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  made.mesh.frustumCulled = false;
  made.mesh.renderOrder = LOOT_LIGHT.renderOrder;
  made.mesh.count = 0;
  made.mesh.visible = false;
  return made;
}

function write(target: Batch, lit: Lit, glow: number, shade: number, y: number, width: number, height: number, extra: number): void {
  const index: number = target.count;
  if (index >= LOOT_LIGHT.capacity) return;
  const matrix: Float32Array = target.matrices;
  matrix[index * 16 + 12] = lit.x;
  matrix[index * 16 + 13] = y;
  matrix[index * 16 + 14] = lit.z;
  target.tint.setXYZ(index, lit.tint.r, lit.tint.g, lit.tint.b);
  target.glow.setX(index, glow);
  target.shade.setX(index, shade);
  target.seed.setX(index, lit.seed);
  target.size.setXYZ(index, width, height, extra);
  target.count = index + 1;
}

function upload(buffer: InstancedBufferAttribute, count: number): void {
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(0, count * buffer.itemSize);
  buffer.needsUpdate = true;
}

function flush(target: Batch): void {
  target.mesh.count = target.count;
  target.mesh.visible = target.count > 0;
  if (target.count === 0) return;
  upload(target.mesh.instanceMatrix, target.count);
  upload(target.tint, target.count);
  upload(target.glow, target.count);
  upload(target.shade, target.count);
  upload(target.seed, target.count);
  upload(target.size, target.count);
}

export function createLootLights(): LootLights {
  const time: IUniform<number> = { value: 0 };
  const material = (vertexShader: string, fragmentShader: string): ShaderMaterial => new ShaderMaterial({ uniforms: { uTime: time }, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide, ...BLEND });
  const plane: PlaneGeometry = new PlaneGeometry(1, 1);
  const shafts: Batch = batch(plane, material(SHAFT_VERTEX, SHAFT_FRAGMENT));
  const bolts: Batch = batch(plane, material(STANDING_VERTEX, BOLT_FRAGMENT));
  const pools: Batch = batch(plane, material(FLOOR_VERTEX, POOL_FRAGMENT));
  const glints: Batch = batch(plane, material(GLINT_VERTEX, GLINT_FRAGMENT));
  pools.mesh.renderOrder = LOOT_LIGHT.renderOrder - 1;
  glints.mesh.renderOrder = LOOT_LIGHT.renderOrder + 1;
  plane.dispose();
  const batches: readonly Batch[] = [pools, shafts, bolts, glints];
  const stands: readonly InstancedMesh[] = batches.map((entry: Batch): InstancedMesh => {
    const stand: InstancedMesh = new InstancedMesh(entry.mesh.geometry, entry.mesh.material, 1);
    stand.frustumCulled = false;
    return stand;
  });
  const live: Lit[] = [];
  let dirty: boolean = false;
  const xs: Float32Array = new Float32Array(LOOT_LIGHT.capacity);
  const zs: Float32Array = new Float32Array(LOOT_LIGHT.capacity);

  const add = (kind: LightKind, color: string, step: number, seed: number): LootLight => {
    const lit: Lit = { kind, look: lookOf(kind, step), tint: new Color(kind === 'bolt' ? LOOT_LIGHT.bolt.color : color), seed, presence: hidden(), x: 0, floor: 0, z: 0, target: 0, waited: false, surging: null, released: false };
    live.push(lit);
    dirty = true;
    return {
      place(x: number, floor: number, z: number): void {
        if (lit.x === x && lit.floor === floor && lit.z === z) return;
        dirty = true;
        lit.x = x;
        lit.floor = floor;
        lit.z = z;
      },
      show(on: boolean): void {
        if (lit.released) return;
        if (!on) lit.waited = true;
        else if (lit.waited && lit.target === 0) lit.surging = 0;
        const target: number = on ? 1 : 0;
        if (target === lit.target) return;
        lit.target = target;
        dirty = true;
      },
      release(): void {
        dirty = true;
        lit.released = true;
        lit.target = 0;
      },
    };
  };

  const draw = (lit: Lit, share: number, dt: number): void => {
    const surge: Surge = lit.surging === null ? CALM_SURGE : surgeAt(lit.surging);
    if (lit.surging !== null) {
      lit.surging += dt;
      if (surge === CALM_SURGE) lit.surging = null;
    }
    if (lit.surging !== null && lit.target > 0) lit.presence.value = Math.max(lit.presence.value, Math.min(1, lit.surging * LOOT_LIGHT.surgeIn));
    if (lit.surging !== null || lit.presence.value !== lit.target || lit.presence.velocity !== 0) dirty = true;
    const seen: number = lit.presence.value;
    if (seen <= 0) return;
    const shining: number = seen * share * surge.glow;
    const look: Look = lit.look;
    if (look.width > 0) {
      write(lit.kind === 'bolt' ? bolts : shafts, lit, look.glow * shining, look.shade * seen, lit.floor, look.width, look.height * surge.height, look.core);
      write(pools, lit, look.glow * look.poolGlow * shining, look.poolShade * seen, lit.floor + LOOT_LIGHT.poolLift, look.pool, look.pool, 0);
    }
    if (look.glint > 0) write(glints, lit, look.glintGlow * shining, 0, lit.floor, look.glint, look.glint, look.steady);
  };

  return {
    meshes: batches.map((entry: Batch): Object3D => entry.mesh),
    add,
    update(now: number, dt: number): void {
      time.value = now;
      if (!dirty) return;
      dirty = false;
      for (let index: number = live.length - 1; index >= 0; index -= 1) {
        const lit: Lit | undefined = live[index];
        if (lit === undefined) continue;
        settle(lit.presence, lit.target, dt);
        if (!lit.released || lit.presence.value > 0) continue;
        const last: Lit | undefined = live[live.length - 1];
        if (last !== undefined) live[index] = last;
        live.pop();
      }
      let crowd: number = 0;
      for (const lit of live) {
        if (lit.kind !== 'shaft' || crowd >= LOOT_LIGHT.capacity) continue;
        xs[crowd] = lit.x;
        zs[crowd] = lit.z;
        crowd += 1;
      }
      for (const entry of batches) entry.count = 0;
      let shaftIndex: number = 0;
      for (const lit of live) {
        if (lit.kind === 'glow' || lit.kind === 'glint') continue;
        const share: number = lit.kind === 'shaft' ? crowdShare(xs, zs, crowd, shaftIndex) : 1;
        if (lit.kind === 'shaft') shaftIndex += 1;
        draw(lit, share, dt);
      }
      for (const lit of live) if (lit.kind === 'glow' || lit.kind === 'glint') draw(lit, 1, dt);
      for (const entry of batches) flush(entry);
    },
    clear(): void {
      live.length = 0;
      dirty = false;
      for (const entry of batches) {
        entry.count = 0;
        flush(entry);
      }
    },
    standIns(): Object3D[] {
      for (const stand of stands) unwarm(stand);
      return [...stands];
    },
  };
}
