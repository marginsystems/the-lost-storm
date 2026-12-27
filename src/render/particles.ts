import { liftHere } from './terrain-lift.ts';
import type { Color, Scene } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { renderBudget } from '../mobile/quality.ts';
import { skipRainMirror } from './rain-mirror.ts';

export const PARTICLES = {
  capacity: 2400,
  pointScale: 520,
  lean: 0.36,
  burstCap: 80,
  fadeIn: 0.04,
  fadeInShare: 0.3,
  fadeOut: 2.2,
  floorGap: 0.03,
} as const;

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface BurstOptions {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly count: number;
  readonly color: Color;
  readonly speed: Range;
  readonly lift: Range;
  readonly life: Range;
  readonly size: Range;
  readonly gravity: number;
  readonly drag: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly spread: number;
  readonly jitter: number;
}

export interface ParticleSystem {
  burst(options: BurstOptions): void;
  setDensity(density: number): void;
  update(dt: number): void;
  clear(): void;
}

const VERTEX: string = `
attribute float size;
attribute float alpha;
attribute vec3 tint;
uniform float uScale;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vAlpha = alpha;
  vTint = tint;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(0.1, -view.z);
  gl_Position = projectionMatrix * view;
  vec4 leaned = projectionMatrix * vec4(view.xy, view.z + size * ${PARTICLES.lean.toFixed(2)}, 1.0);
  gl_Position.z = leaned.z / leaned.w * gl_Position.w;
}
`;

const FRAGMENT: string = `
varying float vAlpha;
varying vec3 vTint;
void main() {
  vec2 offset = gl_PointCoord - vec2(0.5);
  float falloff = 1.0 - smoothstep(0.0, 0.5, length(offset));
  if (falloff <= 0.002) discard;
  gl_FragColor = vec4(vTint * falloff * vAlpha, falloff * vAlpha);
}
`;

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function particleAlpha(life: number, span: number): number {
  if (!(span > 0) || !(life > 0)) return 0;
  const age: number = Math.max(0, span - life);
  const fadeIn: number = Math.min(PARTICLES.fadeIn, span * PARTICLES.fadeInShare);
  return smooth(age / fadeIn) * Math.min(1, (life / span) * PARTICLES.fadeOut);
}

export function burstCount(count: number, density: number, roll: number): number {
  return Math.max(0, Math.min(PARTICLES.burstCap, Math.floor(count * density + roll)));
}

function pick(range: Range): number {
  return range.min + (range.max - range.min) * Math.random();
}

function upload(buffer: BufferAttribute, first: number, limit: number): void {
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(first * buffer.itemSize, (limit - first) * buffer.itemSize);
  buffer.needsUpdate = true;
}

export interface OwnedParticles extends ParticleSystem {
  dispose(): void;
}

export function createParticles(scene: Scene, floor: (x: number, z: number) => number = liftHere): OwnedParticles {
  const capacity: number = Math.max(1, Math.min(PARTICLES.capacity, renderBudget().particleCapacity));
  const positions: Float32Array = new Float32Array(capacity * 3);
  const tints: Float32Array = new Float32Array(capacity * 3);
  const sizes: Float32Array = new Float32Array(capacity);
  const alphas: Float32Array = new Float32Array(capacity);
  const velocities: Float32Array = new Float32Array(capacity * 3);
  const lives: Float32Array = new Float32Array(capacity);
  const spans: Float32Array = new Float32Array(capacity);
  const baseSizes: Float32Array = new Float32Array(capacity);
  const gravities: Float32Array = new Float32Array(capacity);
  const drags: Float32Array = new Float32Array(capacity);
  const floors: Float32Array = new Float32Array(capacity);
  let cursor: number = 0;

  const geometry: BufferGeometry = new BufferGeometry();
  const positionAttribute: BufferAttribute = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const tintAttribute: BufferAttribute = new BufferAttribute(tints, 3).setUsage(DynamicDrawUsage);
  const sizeAttribute: BufferAttribute = new BufferAttribute(sizes, 1).setUsage(DynamicDrawUsage);
  const alphaAttribute: BufferAttribute = new BufferAttribute(alphas, 1).setUsage(DynamicDrawUsage);
  const indices: Uint16Array = new Uint16Array(capacity);
  const active: BufferAttribute = new BufferAttribute(indices, 1).setUsage(DynamicDrawUsage);
  geometry.setIndex(active);
  geometry.setDrawRange(0, 0);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('tint', tintAttribute);
  geometry.setAttribute('size', sizeAttribute);
  geometry.setAttribute('alpha', alphaAttribute);
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uScale: { value: PARTICLES.pointScale } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points: Points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 10;
  points.visible = false;
  skipRainMirror(points);
  scene.add(points);

  let density: number = 1;
  let first: number = capacity;
  let limit: number = 0;
  let tintFirst: number = capacity;
  let tintLimit: number = 0;

  return {
    setDensity(next: number): void {
      density = next;
    },
    burst(options: BurstOptions): void {
      const count: number = burstCount(options.count, density, Math.random());
      const baseAngle: number = Math.atan2(options.dirX, options.dirZ);
      const lift: number = count > 0 ? floor(options.x, options.z) : 0;
      if (count > 0) {
        const end: number = cursor + count;
        first = end > capacity ? 0 : Math.min(first, cursor);
        limit = Math.min(capacity, Math.max(limit, end));
        tintFirst = end > capacity ? 0 : Math.min(tintFirst, cursor);
        tintLimit = Math.min(capacity, Math.max(tintLimit, end));
      }
      for (let spawned: number = 0; spawned < count; spawned += 1) {
        const index: number = cursor;
        cursor = (cursor + 1) % capacity;
        const angle: number = baseAngle + (Math.random() - 0.5) * options.spread;
        const speed: number = pick(options.speed);
        positions[index * 3] = options.x + (Math.random() - 0.5) * options.jitter;
        floors[index] = lift;
        positions[index * 3 + 1] = options.y + (floors[index] ?? 0) + (Math.random() - 0.5) * options.jitter;
        positions[index * 3 + 2] = options.z + (Math.random() - 0.5) * options.jitter;
        velocities[index * 3] = Math.sin(angle) * speed;
        velocities[index * 3 + 1] = pick(options.lift);
        velocities[index * 3 + 2] = Math.cos(angle) * speed;
        tints[index * 3] = options.color.r;
        tints[index * 3 + 1] = options.color.g;
        tints[index * 3 + 2] = options.color.b;
        const life: number = pick(options.life);
        lives[index] = life;
        spans[index] = life;
        baseSizes[index] = pick(options.size);
        gravities[index] = options.gravity;
        drags[index] = options.drag;
      }
    },
    update(dt: number): void {
      if (limit === 0) return;
      let count: number = 0;
      let changed: boolean = false;
      for (let index: number = first; index < limit; index += 1) {
        const life: number = lives[index] ?? 0;
        if (life <= 0) {
          alphas[index] = 0;
          continue;
        }

        const next: number = life - dt;
        lives[index] = next;
        if (next <= 0) {
          alphas[index] = 0;
          continue;
        }
        if (indices[count] !== index) {
          indices[count] = index;
          changed = true;
        }
        count += 1;
        const drag: number = Math.exp(-(drags[index] ?? 0) * dt);
        const vx: number = (velocities[index * 3] ?? 0) * drag;
        const vy: number = ((velocities[index * 3 + 1] ?? 0) - (gravities[index] ?? 0) * dt) * drag;
        const vz: number = (velocities[index * 3 + 2] ?? 0) * drag;
        velocities[index * 3] = vx;
        velocities[index * 3 + 1] = vy;
        velocities[index * 3 + 2] = vz;
        positions[index * 3] = (positions[index * 3] ?? 0) + vx * dt;
        positions[index * 3 + 1] = Math.max((floors[index] ?? 0) + PARTICLES.floorGap, (positions[index * 3 + 1] ?? 0) + vy * dt);
        positions[index * 3 + 2] = (positions[index * 3 + 2] ?? 0) + vz * dt;
        const span: number = spans[index] ?? 1;
        const t: number = Math.max(0, next) / Math.max(1e-4, span);
        alphas[index] = particleAlpha(next, span);
        sizes[index] = (baseSizes[index] ?? 0) * (0.35 + 0.65 * t);
      }
      first = count === 0 ? capacity : (indices[0] ?? 0);
      limit = count === 0 ? 0 : (indices[count - 1] ?? capacity - 1) + 1;
      if (count > 0) {
        upload(positionAttribute, first, limit);
        upload(sizeAttribute, first, limit);
        upload(alphaAttribute, first, limit);
        if (tintLimit > tintFirst) {
          upload(tintAttribute, tintFirst, tintLimit);
          tintFirst = capacity;
          tintLimit = 0;
        }
        if (changed || count > geometry.drawRange.count) upload(active, 0, count);
      } else {
        tintFirst = capacity;
        tintLimit = 0;
      }
      geometry.setDrawRange(0, count);
      points.visible = count > 0;
    },
    clear(): void {
      lives.fill(0);
      alphas.fill(0);
      geometry.setDrawRange(0, 0);
      first = capacity;
      limit = 0;
      tintFirst = capacity;
      tintLimit = 0;
      points.visible = false;
    },
    dispose(): void {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
