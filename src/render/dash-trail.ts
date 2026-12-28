import type { Scene } from 'three';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { Vec2 } from '../../sim/math.ts';
import { findActor } from '../../sim/world/combat.ts';
import { isDashing } from '../../sim/world/dash.ts';
import type { Actor, World } from '../../sim/world/types.ts';
import type { Mote, Shed, Source } from './hit-matter.ts';
import { shed } from './hit-matter.ts';
import { rollDrops } from './impact-spray.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import type { Scatter } from './spark-spray.ts';
import { disturbWater, WAKE } from './rain-steps.ts';
import { GLOW_CLOCK } from './surface-glow.ts';
import { floorUp } from './terrain-lift.ts';

export const DASH_TRAIL = {
  samples: 24,
  fade: 0.16,
  low: 0.25,
  high: 1.25,
  opacity: 0.19,
  puffCount: 9,
  puffLift: 0.15,
  kickEvery: 0.6,
  kickCount: 3,
  sprayCount: 8,
  dustShade: 0.42,
  dustGrey: 0.55,
  footFade: 0.4,
  feather: 0.45,
  wakeSpread: Math.PI * 0.9,
  kickSpread: Math.PI * 0.6,
  mistShare: 0.55,
  dropShare: 1.8,
  splash: {
    speed: { min: 1, max: 3 },
    lift: { min: 2, max: 4.2 },
    life: { min: 0.4, max: 0.7 },
    size: { min: 0.12, max: 0.26 },
    gravity: 11,
    drag: 0.4,
    spread: Math.PI * 2,
    jitter: 0.2,
  },
} as const;

export const DASH_DUST: Shed = { kind: 'puff', count: DASH_TRAIL.puffCount, colors: [], speed: { from: 1, to: 4.6 }, lift: { from: 0.1, to: 0.8 }, life: { from: 0.35, to: 0.7 }, size: { from: 0.2, to: 0.46 }, spread: Math.PI * 0.45, stretch: 0, gravity: 0.3, drag: 3.2, glow: 0.6, cover: 0.3 };

export const DASH_MIST: Shed = { ...DASH_DUST, colors: [0x434e5b, 0x37414d], life: { from: 0.25, to: 0.5 }, size: { from: 0.16, to: 0.38 }, glow: 0.4, cover: 0.16 };

export { DASH_DROPS } from './impact-spray.ts';

interface Underfoot {
  readonly dust: Color;
  readonly foam: Color | null;
  readonly wet: boolean;
}

function dashShed({ dust, wet }: Underfoot, count: number, spread: number): Shed {
  if (!wet) return { ...DASH_DUST, count, spread, colors: [dustTone(dust)] };
  return { ...DASH_MIST, count: Math.max(1, Math.round(count * DASH_TRAIL.mistShare)), spread };
}

export function dustTone(dust: Color): number {
  const grey: number = (dust.r + dust.g + dust.b) / 3;
  return new Color(grey, grey, grey).lerp(dust, 1 - DASH_TRAIL.dustGrey).multiplyScalar(DASH_TRAIL.dustShade).getHex();
}

interface Sample {
  readonly x: number;
  readonly z: number;
  age: number;
}

interface Trail {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly positions: Float32Array;
  readonly alphas: Float32Array;
  readonly samples: Sample[];
  readonly underfoot: Underfoot;
  readonly direction: Vec2;
  travelled: number;
  live: boolean;
}

export interface DashTrails {
  start(actorId: number, from: Vec2, direction: Vec2, color: Color, dust: Color, foam: Color | null, wet?: boolean): void;
  land(at: Vec2, direction: Vec2, dust: Color, foam: Color | null, wet?: boolean): void;
  update(dt: number, world: World): void;
  clear(): void;
}

const VERTEX: string = `
attribute float alpha;
varying float vAlpha;
varying float vHeight;
void main() {
  vAlpha = alpha;
  vHeight = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT: string = `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying float vHeight;
void main() {
  float top = 1.0 - smoothstep(${(DASH_TRAIL.high - DASH_TRAIL.feather).toFixed(3)}, ${DASH_TRAIL.high.toFixed(3)}, vHeight);
  float foot = smoothstep(${DASH_TRAIL.low.toFixed(3)}, ${(DASH_TRAIL.low + DASH_TRAIL.feather * 0.5).toFixed(3)}, vHeight);
  gl_FragColor = vec4(uColor, vAlpha * uOpacity * top * foot);
}
`;

function actorOf(world: World, id: number): Actor | null {
  return findActor(world, id);
}

function trailMesh(color: Color): Trail {
  const count: number = DASH_TRAIL.samples;
  const positions: Float32Array = new Float32Array(count * 2 * 3);
  const alphas: Float32Array = new Float32Array(count * 2);
  const indices: number[] = [];
  for (let index: number = 0; index < count - 1; index += 1) {
    const a: number = index * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('alpha', new BufferAttribute(alphas, 1).setUsage(DynamicDrawUsage));
  geometry.setIndex(indices);
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uColor: { value: color }, uOpacity: { value: DASH_TRAIL.opacity } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, positions, alphas, samples: [], underfoot: { dust: color, foam: null, wet: false }, direction: { x: 0, z: 1 }, travelled: 0, live: true };
}

export function dashTrailKeeper(color: Color): Mesh<BufferGeometry, ShaderMaterial> {
  return trailMesh(color).mesh;
}

function writeTrail(trail: Trail): void {
  const last: number = DASH_TRAIL.samples - 1;
  for (let index: number = 0; index <= last; index += 1) {
    const sample: Sample | undefined = trail.samples[Math.min(index, trail.samples.length - 1)];
    const x: number = sample?.x ?? 0;
    const z: number = sample?.z ?? 0;
    const fade: number = sample === undefined || index >= trail.samples.length ? 0 : Math.max(0, 1 - sample.age / DASH_TRAIL.fade);
    const base: number = index * 6;
    trail.positions[base] = x;
    trail.positions[base + 1] = floorUp(x, DASH_TRAIL.low, z);
    trail.positions[base + 2] = z;
    trail.positions[base + 3] = x;
    trail.positions[base + 4] = floorUp(x, DASH_TRAIL.high, z);
    trail.positions[base + 5] = z;
    trail.alphas[index * 2] = fade * DASH_TRAIL.footFade;
    trail.alphas[index * 2 + 1] = fade;
  }
  const position: unknown = trail.mesh.geometry.getAttribute('position');
  const alpha: unknown = trail.mesh.geometry.getAttribute('alpha');
  if (position instanceof BufferAttribute) position.needsUpdate = true;
  if (alpha instanceof BufferAttribute) alpha.needsUpdate = true;
}

export function createDashTrails(scene: Scene, particles: ParticleSystem, scatter: Scatter, random: () => number = Math.random): DashTrails {
  const trails: Map<number, Trail> = new Map<number, Trail>();

  const kick = (x: number, z: number, underfoot: Underfoot, count: number, toward: Vec2, spread: number): void => {
    const { foam } = underfoot;
    if (foam === null) {
      const from: Source = { x, y: DASH_TRAIL.puffLift, z, dirX: toward.x, dirZ: toward.z, weight: 0, crit: false };
      const motes: Mote[] = shed(dashShed(underfoot, count, spread / 2), from, 1, random);
      if (underfoot.wet) motes.push(...rollDrops(from, Math.round(count * DASH_TRAIL.dropShare), random));
      scatter(x, z, motes);
      return;
    }
    const splash: BurstOptions = { x, y: DASH_TRAIL.puffLift, z, count, color: foam, dirX: toward.x, dirZ: toward.z, ...DASH_TRAIL.splash, spread };
    particles.burst(splash);
  };

  const drop = (actorId: number, trail: Trail): void => {
    trail.mesh.removeFromParent();
    trail.mesh.geometry.dispose();
    trail.mesh.material.dispose();
    trails.delete(actorId);
  };

  return {
    start(actorId: number, from: Vec2, direction: Vec2, color: Color, dust: Color, foam: Color | null, wet: boolean = false): void {
      const old: Trail | undefined = trails.get(actorId);
      if (old !== undefined) drop(actorId, old);
      const trail: Trail = { ...trailMesh(color), underfoot: { dust, foam, wet }, direction: { x: direction.x, z: direction.z } };
      trail.samples.push({ x: from.x, z: from.z, age: 0 });
      scene.add(trail.mesh);
      trails.set(actorId, trail);
      kick(from.x, from.z, trail.underfoot, DASH_TRAIL.puffCount, { x: -direction.x, z: -direction.z }, DASH_TRAIL.wakeSpread);
    },
    land(at: Vec2, direction: Vec2, dust: Color, foam: Color | null, wet: boolean = false): void {
      kick(at.x, at.z, { dust, foam, wet }, DASH_TRAIL.puffCount, direction, DASH_TRAIL.wakeSpread);
    },
    update(dt: number, world: World): void {
      for (const [actorId, trail] of trails) {
        for (const sample of trail.samples) sample.age += dt;
        const actor: Actor | null = actorOf(world, actorId);
        trail.live = trail.live && actor !== null && isDashing(actor);
        if (trail.live && actor !== null) {
          const head: Sample | undefined = trail.samples[0];
          const step: number = head === undefined ? 0 : Math.hypot(actor.pos.x - head.x, actor.pos.z - head.z);
          trail.samples.unshift({ x: actor.pos.x, z: actor.pos.z, age: 0 });
          trail.travelled += step;
          if (trail.travelled >= DASH_TRAIL.kickEvery) {
            trail.travelled %= DASH_TRAIL.kickEvery;
            const spray: boolean = disturbWater(world.zone, actor.pos.x, actor.pos.z, trail.direction.x, trail.direction.z, GLOW_CLOCK.value, WAKE.heavy);
            const bed: Underfoot = spray ? { ...trail.underfoot, wet: true } : trail.underfoot;
            kick(actor.pos.x, actor.pos.z, bed, spray ? DASH_TRAIL.sprayCount : DASH_TRAIL.kickCount, { x: -trail.direction.x, z: -trail.direction.z }, DASH_TRAIL.kickSpread);
          }
        }
        if (trail.samples.length > DASH_TRAIL.samples) trail.samples.length = DASH_TRAIL.samples;
        const newest: Sample | undefined = trail.samples[0];
        if (!trail.live && (newest === undefined || newest.age >= DASH_TRAIL.fade)) {
          drop(actorId, trail);
          continue;
        }
        writeTrail(trail);
      }
    },
    clear(): void {
      for (const [actorId, trail] of trails) drop(actorId, trail);
    },
  };
}
