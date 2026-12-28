import type { Color, IUniform } from 'three';
import { ClampToEdgeWrapping, DataTexture, LinearFilter, NoColorSpace, Vector4 } from 'three';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import { areaOf } from '../../sim/world/areas.ts';
import type { AreaState, PlayerState, ProjectileState, World } from '../../sim/world/types.ts';
import { isFlying } from './flight-fx.ts';
import { floorUp } from './terrain-lift.ts';

export const SKILL_LIGHTS = {
  slots: 8,
  mobileSlots: 4,
  lutSize: 64,
  dial: { radius: 6.5, gain: 3.2, height: 1.28, reach: 15, fade: 4, rise: 0.55 },
  falloffKnee: 4.5,
  verticalScale: 1.35,
  auraReach: 6,
  auraHeight: 0.9,
  fireAuraGain: 12,
  auraGain: 8,
  auraBreathRate: 3.0,
  auraBreathDepth: 0.09,
  flightRadius: 6.5,
  flightHeight: 1.35,
  flightGain: 15,
  birdRadius: 5.2,
  birdHeight: 1.25,
  birdGain: 14,
  maxProjectiles: 3,
  birdWake: 5.5,
  birdWakeShare: 0.4,
  birdFadeOut: 1.6,
  birdFlickerRate: 17.0,
  birdFlutterRate: 7.3,
  birdFlickerDepth: 0.16,
  emberSeconds: 0.4,
  emberRadiusShare: 0.75,
  emberGain: 0.8,
  emberKeep: 6,
  bakeShade: 0.25,
  patchRadiusMin: 4.2,
  patchRadiusScale: 3.6,
  patchHeight: 1.0,
  patchGain: 11,
  patchMax: 4.5,
  patchFlickerRate: 11.0,
  patchFlickerDepth: 0.14,
} as const;

export interface SkillLightTail {
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly share: number;
}

export interface SkillBounceLight {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly color: string;
  readonly strength: number;
  readonly tail?: SkillLightTail;
}

export interface LitShot {
  readonly id: number;
  readonly light: SkillBounceLight;
}

export interface SkillLightEmbers {
  observe(time: number, shots: readonly LitShot[], alive: (id: number) => boolean): void;
  lights(time: number): SkillBounceLight[];
  clear(): void;
}

interface Ember {
  readonly light: SkillBounceLight;
  readonly seed: number;
  readonly at: number;
}

const NO_TAIL: SkillLightTail = { dx: 0, dy: 0, dz: 0, share: 1 };

export const SKILL_LIGHT_SHADE: string = 'zoneLightSkillShade';

export interface SkillLightUniforms {
  readonly uSkillLightLut: IUniform<DataTexture>;
  readonly uSkillLightPos: IUniform<Vector4[]>;
  readonly uSkillLightCol: IUniform<Vector4[]>;
  readonly uSkillLightAxis: IUniform<Vector4[]>;
  readonly uSkillLightCount: IUniform<number>;
}

export function skillLightFalloff(distanceShare: number): number {
  const u: number = Math.min(1, Math.max(0, distanceShare));
  const window: number = 1 - u * u;
  return (window * window) / (1 + SKILL_LIGHTS.falloffKnee * u * u);
}

export function buildSkillLightLut(size: number = SKILL_LIGHTS.lutSize): DataTexture {
  const data: Uint8Array = new Uint8Array(size * 4);
  for (let index: number = 0; index < size; index += 1) {
    const share: number = index / Math.max(1, size - 1);
    const encoded: number = Math.round(Math.sqrt(skillLightFalloff(share)) * 255);
    const offset: number = index * 4;
    data[offset] = encoded;
    data[offset + 1] = encoded;
    data[offset + 2] = encoded;
    data[offset + 3] = 255;
  }
  const texture: DataTexture = new DataTexture(data, size, 1);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const POSITIONS: Vector4[] = Array.from({ length: SKILL_LIGHTS.slots }, (): Vector4 => new Vector4(0, 0, 0, 1));
const COLORS: Vector4[] = Array.from({ length: SKILL_LIGHTS.slots }, (): Vector4 => new Vector4(0, 0, 0, 0));
const AXES: Vector4[] = Array.from({ length: SKILL_LIGHTS.slots }, (): Vector4 => new Vector4(0, 0, 0, 1));

export const SKILL_LIGHT_UNIFORMS: SkillLightUniforms = {
  uSkillLightLut: { value: buildSkillLightLut() },
  uSkillLightPos: { value: POSITIONS },
  uSkillLightCol: { value: COLORS },
  uSkillLightAxis: { value: AXES },
  uSkillLightCount: { value: 0 },
};

export const SKILL_LIGHT_FRAGMENT_HEAD: string = [
  'uniform sampler2D uSkillLightLut;',
  `uniform vec4 uSkillLightPos[${SKILL_LIGHTS.slots}];`,
  `uniform vec4 uSkillLightCol[${SKILL_LIGHTS.slots}];`,
  `uniform vec4 uSkillLightAxis[${SKILL_LIGHTS.slots}];`,
  'uniform float uSkillLightCount;',
].join('\n');

export const SKILL_LIGHT_FRAGMENT_BODY: string = [
  'if ( uSkillLightCount > 0.5 ) {',
  '  vec3 skillBounce = vec3( 0.0 );',
  `  for ( int slIndex = 0; slIndex < ${SKILL_LIGHTS.slots}; slIndex++ ) {`,
  '    if ( float( slIndex ) >= uSkillLightCount ) break;',
  '    vec4 slPos = uSkillLightPos[ slIndex ];',
  '    vec4 slAxis = uSkillLightAxis[ slIndex ];',
  '    vec3 slRel = vZoneLightWorld - slPos.xyz;',
  '    float slAlong = clamp( dot( slRel, slAxis.xyz ) / max( dot( slAxis.xyz, slAxis.xyz ), 0.0001 ), 0.0, 1.0 );',
  '    vec3 slDelta = slRel - slAxis.xyz * slAlong;',
  `    slDelta.y *= ${SKILL_LIGHTS.verticalScale.toFixed(2)};`,
  '    float slDist = length( slDelta ) * slPos.w;',
  '    if ( slDist < 1.0 ) {',
  '      float slTap = textureLod( uSkillLightLut, vec2( slDist, 0.5 ), 0.0 ).r;',
  '      skillBounce += uSkillLightCol[ slIndex ].rgb * ( slTap * slTap * uSkillLightCol[ slIndex ].a * mix( 1.0, slAxis.w, slAlong ) );',
  '    }',
  '  }',
  `  skillBounce *= mix( 1.0, ${SKILL_LIGHT_SHADE}, ${SKILL_LIGHTS.bakeShade.toFixed(2)} );`,
  '  reflectedLight.directDiffuse += skillBounce * material.diffuseContribution * RECIPROCAL_PI;',
  '}',
].join('\n');

function areaMidpoint(area: AreaState): { readonly x: number; readonly z: number } {
  if (area.reach <= 0) return area.pos;
  return { x: area.pos.x + area.toward.x * area.reach * 0.5, z: area.pos.z + area.toward.z * area.reach * 0.5 };
}

function spreadPick<T>(items: readonly T[], count: number, posOf: (item: T) => { readonly x: number; readonly z: number }): T[] {
  if (count <= 0 || items.length === 0) return [];
  if (items.length <= count) return [...items];
  const chosen: T[] = [];
  const first: T | undefined = items[0];
  if (first === undefined) return chosen;
  chosen.push(first);
  while (chosen.length < count) {
    let best: T | undefined;
    let bestSq: number = -1;
    for (const candidate of items) {
      if (chosen.includes(candidate)) continue;
      const at = posOf(candidate);
      let nearestSq: number = Infinity;
      for (const picked of chosen) {
        const other = posOf(picked);
        const dx: number = at.x - other.x;
        const dz: number = at.z - other.z;
        nearestSq = Math.min(nearestSq, dx * dx + dz * dz);
      }
      if (nearestSq > bestSq) {
        bestSq = nearestSq;
        best = candidate;
      }
    }
    if (best === undefined) break;
    chosen.push(best);
  }
  return chosen;
}

function birdFlicker(time: number, id: number): number {
  const wave: number = 0.6 * Math.sin(time * SKILL_LIGHTS.birdFlickerRate + id * 2.3) + 0.4 * Math.sin(time * SKILL_LIGHTS.birdFlutterRate + id * 0.9);
  return 1 + SKILL_LIGHTS.birdFlickerDepth * wave;
}

function smoothShare(value: number): number {
  const t: number = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function birdLight(shot: ProjectileState, time: number): SkillBounceLight {
  const travelled: number = Math.hypot(shot.pos.x - shot.from.x, shot.pos.z - shot.from.z);
  const wake: number = Math.min(travelled, SKILL_LIGHTS.birdWake);
  const y: number = floorUp(shot.pos.x, SKILL_LIGHTS.birdHeight, shot.pos.z);
  const tailX: number = shot.pos.x - shot.direction.x * wake;
  const tailZ: number = shot.pos.z - shot.direction.z * wake;
  const fade: number = smoothShare(shot.distanceLeft / SKILL_LIGHTS.birdFadeOut);
  return {
    x: shot.pos.x,
    y,
    z: shot.pos.z,
    radius: SKILL_LIGHTS.birdRadius,
    color: shot.skill.vfx.color,
    strength: SKILL_LIGHTS.birdGain * shot.skill.vfx.light * fade * birdFlicker(time, shot.id),
    tail: { dx: tailX - shot.pos.x, dy: floorUp(tailX, SKILL_LIGHTS.birdHeight, tailZ) - y, dz: tailZ - shot.pos.z, share: SKILL_LIGHTS.birdWakeShare },
  };
}

export function createSkillLightEmbers(): SkillLightEmbers {
  let seen: Map<number, SkillBounceLight> = new Map<number, SkillBounceLight>();
  let embers: Ember[] = [];
  let last: number = -Infinity;
  return {
    observe(time: number, shots: readonly LitShot[], alive: (id: number) => boolean): void {
      if (time < last) {
        seen = new Map<number, SkillBounceLight>();
        embers = [];
      }
      last = time;
      const now: Map<number, SkillBounceLight> = new Map<number, SkillBounceLight>();
      for (const shot of shots) now.set(shot.id, shot.light);
      for (const [id, light] of seen) {
        if (!now.has(id) && !alive(id) && light.strength > 0) embers.push({ light, seed: id, at: time });
      }
      seen = now;
      embers = embers.filter((ember: Ember): boolean => time - ember.at < SKILL_LIGHTS.emberSeconds).slice(-SKILL_LIGHTS.emberKeep);
    },
    lights(time: number): SkillBounceLight[] {
      const out: SkillBounceLight[] = [];
      for (let index: number = embers.length - 1; index >= 0; index -= 1) {
        const ember: Ember | undefined = embers[index];
        if (ember === undefined) continue;
        const left: number = 1 - (time - ember.at) / SKILL_LIGHTS.emberSeconds;
        if (left <= 0 || left > 1) continue;
        out.push({
          x: ember.light.x,
          y: ember.light.y,
          z: ember.light.z,
          radius: ember.light.radius * SKILL_LIGHTS.emberRadiusShare,
          color: ember.light.color,
          strength: ember.light.strength * SKILL_LIGHTS.emberGain * left * left * birdFlicker(time, ember.seed),
        });
      }
      return out;
    },
    clear(): void {
      seen = new Map<number, SkillBounceLight>();
      embers = [];
      last = -Infinity;
    },
  };
}

const SPINS: WeakMap<PlayerState, SkillBounceLight> = new WeakMap();

export function holdSpinLight(hero: PlayerState, light: SkillBounceLight | null): void {
  if (light === null) SPINS.delete(hero);
  else SPINS.set(hero, light);
}

export function spinLight(hero: PlayerState): SkillBounceLight | undefined {
  return SPINS.get(hero);
}

const EMBERS: SkillLightEmbers = createSkillLightEmbers();

export function collectSkillLights(world: World, maxSlots: number = SKILL_LIGHTS.slots, embers: SkillLightEmbers | null = null): SkillBounceLight[] {
  const limit: number = Math.max(0, Math.min(SKILL_LIGHTS.slots, maxSlots));
  const out: SkillBounceLight[] = [];
  if (limit === 0) return out;

  for (const hero of world.heroes) {
    if (out.length >= limit) break;
    const flame: SkillBounceLight | undefined = spinLight(hero);
    if (flame !== undefined) out.push(flame);
  }

  for (const area of world.areas) {
    if (out.length >= limit) break;
    if (area.timeLeft <= 0) continue;
    const delivery = areaOf(area.skill);
    if (delivery === null || delivery.aura === null || area.skill.vfx.light <= 0) continue;
    const fire: boolean = area.skill.vfx.style === 'fire';
    const pulse: number = 1 + SKILL_LIGHTS.auraBreathDepth * Math.sin(world.time * SKILL_LIGHTS.auraBreathRate + area.id);
    const fade: number = Math.min(1, area.timeLeft / 0.4);
    out.push({
      x: area.pos.x,
      y: floorUp(area.pos.x, SKILL_LIGHTS.auraHeight, area.pos.z),
      z: area.pos.z,
      radius: SKILL_LIGHTS.auraReach,
      color: area.skill.vfx.color,
      strength: (fire ? SKILL_LIGHTS.fireAuraGain : SKILL_LIGHTS.auraGain) * area.skill.vfx.light * pulse * fade,
    });
  }

  for (const hero of world.heroes) {
    if (out.length >= limit) break;
    if (!isFlying(hero)) continue;
    const vfx = hero.action?.skill.vfx;
    if (vfx === undefined || vfx.light <= 0) continue;
    out.push({
      x: hero.pos.x,
      y: floorUp(hero.pos.x, SKILL_LIGHTS.flightHeight, hero.pos.z),
      z: hero.pos.z,
      radius: SKILL_LIGHTS.flightRadius,
      color: vfx.color,
      strength: SKILL_LIGHTS.flightGain * vfx.light,
    });
  }

  const glowingShots: ProjectileState[] = world.projectiles.filter((projectile: ProjectileState): boolean => (projectile.skill.vfx.style === 'firebird' || projectile.skill.vfx.style === 'fire') && projectile.skill.vfx.light > 0);
  const shotBudget: number = Math.min(SKILL_LIGHTS.maxProjectiles, limit - out.length);
  const litShots: LitShot[] = spreadPick(glowingShots, shotBudget, (projectile: ProjectileState) => projectile.pos).map((shot: ProjectileState): LitShot => ({ id: shot.id, light: birdLight(shot, world.time) }));
  for (const shot of litShots) out.push(shot.light);
  embers?.observe(world.time, litShots, (id: number): boolean => world.projectiles.some((projectile: ProjectileState): boolean => projectile.id === id));

  const burnPatches: AreaState[] = world.areas.filter((area: AreaState): boolean => {
    const delivery = areaOf(area.skill);
    return delivery !== null && delivery.aura === null && area.timeLeft > 0 && (area.skill.vfx.burn !== null || area.skill.vfx.style === 'fire') && area.skill.vfx.light > 0;
  });
  for (const patch of spreadPick(burnPatches, limit - out.length, areaMidpoint)) {
    const delivery = areaOf(patch.skill);
    if (delivery === null) continue;
    const mid = areaMidpoint(patch);
    const fade: number = Math.min(1, patch.timeLeft / 0.5);
    const flicker: number = 1 + SKILL_LIGHTS.patchFlickerDepth * Math.sin(world.time * SKILL_LIGHTS.patchFlickerRate + patch.id * 1.7);
    const burnScale: number = patch.skill.vfx.burn === null ? 1 : Math.min(2.2, 0.75 + patch.skill.vfx.burn.light * 0.22);
    out.push({
      x: mid.x,
      y: floorUp(mid.x, SKILL_LIGHTS.patchHeight, mid.z),
      z: mid.z,
      radius: Math.max(SKILL_LIGHTS.patchRadiusMin, (delivery.radius + patch.reach * 0.35) * SKILL_LIGHTS.patchRadiusScale),
      color: patch.skill.vfx.color,
      strength: Math.min(SKILL_LIGHTS.patchMax, SKILL_LIGHTS.patchGain * Math.max(0.35, patch.skill.vfx.light) * burnScale) * fade * flicker,
    });
  }

  if (embers !== null) {
    for (const ember of embers.lights(world.time)) {
      if (out.length >= limit) break;
      out.push(ember);
    }
  }

  return out;
}

export function syncSkillLights(world: World, colorOf: (hex: string) => Color, maxSlots: number = SKILL_LIGHTS.slots, palms: readonly SkillBounceLight[] = []): number {
  const lights: SkillBounceLight[] = collectSkillLights(world, maxSlots, EMBERS);
  for (const light of palms) if (lights.length < maxSlots) lights.push(light);
  if (lights.length < maxSlots) {
    const dial = SKILL_LIGHTS.dial;
    for (const monster of world.monsters) {
      if (!monster.alive || monster.yielded || monster.def.boss === null) continue;
      const finish = MONSTER_FINISHES.get(monster.def.id);
      if (finish?.clockHand !== true) continue;
      const { x, z } = monster.pos;
      const distance: number = Math.hypot(x - world.player.pos.x, z - world.player.pos.z);
      const near: number = smoothShare((dial.reach - distance) / dial.fade);
      const rise: number = 1 - smoothShare(monster.spawnTime / dial.rise);
      if (near * rise <= 0) continue;
      lights.push({ x, y: floorUp(x, dial.height, z), z, radius: dial.radius, color: finish.echo, strength: dial.gain * near * rise });
      break;
    }
  }
  const count: number = Math.min(SKILL_LIGHTS.slots, lights.length);
  for (let index: number = 0; index < count; index += 1) {
    const light: SkillBounceLight | undefined = lights[index];
    const pos: Vector4 | undefined = POSITIONS[index];
    const col: Vector4 | undefined = COLORS[index];
    const axis: Vector4 | undefined = AXES[index];
    if (light === undefined || pos === undefined || col === undefined || axis === undefined) continue;
    const tint: Color = colorOf(light.color);
    const tail: SkillLightTail = light.tail ?? NO_TAIL;
    pos.set(light.x, light.y, light.z, 1 / Math.max(0.25, light.radius));
    col.set(tint.r, tint.g, tint.b, light.strength);
    axis.set(tail.dx, tail.dy, tail.dz, tail.share);
  }
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = count;
  return count;
}

export function clearSkillLights(): void {
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = 0;
  EMBERS.clear();
}
