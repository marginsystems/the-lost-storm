import type { IUniform, Object3D } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import type { TailwindTier } from '../../sim/content/tailwind-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import { skipRainMirror } from './rain-mirror.ts';
import { floorUp } from './terrain-lift.ts';
import { glsl } from './glsl.ts';

export const HERO_AURA = {
  radius: 1.5,
  glow: 0.26,
  colorRate: 2.5,
  floor: 0.25,
  fill: 0.8,
  width: 0.95,
  wobble: 0.45,
  height: 0.05,
  breathRate: 0.55,
  breathDepth: 0.18,
  motes: 40,
  inner: 0.35,
  outer: 0.8,
  rise: 2.3,
  riseRate: 0.32,
  spin: 0.45,
  size: 0.56,
  slim: 5.5,
  tailSlim: 0.25,
  tailFade: 1.6,
  lean: 0.14,
  pointScale: 520,
  moteGlow: 2.4,
  headAt: 0.2,
  headSharp: 9,
  headGlow: 1.1,
  headWhite: 0.6,
  fadeRate: 2.5,
  flickerRate: 3.1,
  flickerDepth: 0.4,
} as const;

export interface HeroAura {
  update(dt: number, time: number, world: World): void;
}

export interface AuraTarget {
  readonly share: number;
  readonly color: string | null;
}

export function auraTarget(world: World): AuraTarget {
  const tiers: readonly TailwindTier[] = world.content.tailwind.tiers;
  const tier: number = world.player.alive ? world.player.tailwind.tier : 0;
  const def: TailwindTier | undefined = tiers[Math.min(tier, tiers.length) - 1];
  if (tier <= 0 || def === undefined) return { share: 0, color: null };
  return { share: HERO_AURA.floor + (1 - HERO_AURA.floor) * (Math.min(tier, tiers.length) / tiers.length), color: def.color };
}

export function breath(time: number): number {
  return 1 - HERO_AURA.breathDepth * (0.5 + 0.5 * Math.sin(time * HERO_AURA.breathRate * Math.PI * 2));
}

export const HERO_AURA_VERTEX: string = `
attribute vec4 seed;
uniform float uTime;
uniform vec3 uCentre;
uniform float uScale;
uniform float uStrength;
varying float vAlpha;
varying float vLean;
void main() {
  float rise = fract(seed.y + uTime * ${glsl(HERO_AURA.riseRate)} * (0.6 + seed.w * 0.8));
  float turn = seed.x * 6.2832 + uTime * ${glsl(HERO_AURA.spin)} * (seed.w - 0.4);
  float reach = mix(${glsl(HERO_AURA.inner)}, ${glsl(HERO_AURA.outer)}, seed.z) * (1.0 - rise * 0.35);
  vec3 at = uCentre + vec3(cos(turn) * reach, rise * ${glsl(HERO_AURA.rise)}, sin(turn) * reach);
  float life = smoothstep(0.0, 0.15, rise) * (1.0 - smoothstep(0.5, 1.0, rise));
  vAlpha = life * uStrength * (${glsl(1 - HERO_AURA.flickerDepth)} + ${glsl(HERO_AURA.flickerDepth)} * sin(uTime * ${glsl(HERO_AURA.flickerRate)} * (0.7 + seed.w) + seed.x * 30.0));
  vLean = (seed.x - 0.5) * 2.0 * ${glsl(HERO_AURA.lean)};
  vec4 view = modelViewMatrix * vec4(at, 1.0);
  gl_PointSize = ${glsl(HERO_AURA.size)} * (0.6 + seed.w * 0.8) * uScale / max(0.1, -view.z);
  gl_Position = projectionMatrix * view;
}
`;

export const HERO_AURA_FRAGMENT: string = `
uniform vec3 uColor;
varying float vAlpha;
varying float vLean;
void main() {
  float down = gl_PointCoord.y;
  float wide = mix(1.0, ${glsl(HERO_AURA.tailSlim)}, smoothstep(0.15, 1.0, down));
  float side = abs(gl_PointCoord.x - 0.5 - vLean * down * down) * 2.0 * ${glsl(HERO_AURA.slim)} / wide;
  float wisp = (1.0 - smoothstep(0.1, 1.0, side)) * smoothstep(0.0, 0.16, down) * pow(max(0.0, 1.0 - down), ${glsl(HERO_AURA.tailFade)});
  float fromHead = (down - ${glsl(HERO_AURA.headAt)}) * ${glsl(HERO_AURA.headSharp)};
  float head = (1.0 - smoothstep(0.0, 0.7, side)) * exp(-fromHead * fromHead);
  vec3 light = uColor * ${glsl(HERO_AURA.moteGlow)} * wisp + mix(uColor, vec3(1.0), ${glsl(HERO_AURA.headWhite)}) * ${glsl(HERO_AURA.headGlow)} * head;
  gl_FragColor = vec4(light * vAlpha, max(wisp, head) * vAlpha);
}
`;

interface Motes {
  readonly points: Points;
  readonly color: IUniform<Color>;
  readonly centre: IUniform<Vector3>;
  readonly time: IUniform<number>;
  readonly strength: IUniform<number>;
}

function createMotes(random: () => number): Motes {
  const geometry: BufferGeometry = new BufferGeometry();
  const seeds: Float32Array = new Float32Array(HERO_AURA.motes * 4);
  for (let index: number = 0; index < seeds.length; index += 1) seeds[index] = random();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(HERO_AURA.motes * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
  const color: IUniform<Color> = { value: new Color() };
  const centre: IUniform<Vector3> = { value: new Vector3() };
  const time: IUniform<number> = { value: 0 };
  const strength: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: HERO_AURA_VERTEX,
    fragmentShader: HERO_AURA_FRAGMENT,
    uniforms: { uTime: time, uCentre: centre, uScale: { value: HERO_AURA.pointScale }, uStrength: strength, uColor: color },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points: Points = new Points(geometry, material);
  points.frustumCulled = false;
  skipRainMirror(points);
  points.renderOrder = 9;
  return { points, color, centre, time, strength };
}

export function createHeroAura(parent: Object3D, random: () => number = Math.random): HeroAura {
  let light: GroundLight | null = null;
  let level: number = 0;
  const target: Color = new Color();
  const motes: Motes = createMotes(random);
  parent.add(motes.points);
  return {
    update(dt: number, time: number, world: World): void {
      const wanted: AuraTarget = auraTarget(world);
      if (wanted.color !== null) {
        target.set(wanted.color);
        if (level <= 0.001) motes.color.value.copy(target);
        else motes.color.value.lerp(target, Math.min(1, dt * HERO_AURA.colorRate));
      }
      level += (wanted.share - level) * Math.min(1, dt * HERO_AURA.fadeRate);
      if (level < 0.001 && wanted.share === 0) level = 0;
      const { x, z } = world.player.pos;
      motes.time.value = time;
      motes.strength.value = level;
      motes.centre.value.set(x, floorUp(x, 0, z), z);
      if (light === null) {
        if (level <= 0) return;
        light = createGroundLight(motes.color.value.clone(), { kind: 'round', radius: HERO_AURA.radius, inner: 0, arc: Math.PI * 2 }, { fill: HERO_AURA.fill, band: 0, width: HERO_AURA.width, wobble: HERO_AURA.wobble });
        parent.add(light.mesh);
      }
      light.tint(motes.color.value);
      light.mesh.position.set(x, floorUp(x, HERO_AURA.height, z), z);
      light.show(HERO_AURA.glow * level * breath(time));
      light.step(dt, time);
    },
  };
}
