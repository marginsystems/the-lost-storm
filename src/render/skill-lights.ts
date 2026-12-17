import type { Color, IUniform } from 'three';
import { ClampToEdgeWrapping, DataTexture, LinearFilter, NoColorSpace, Vector4 } from 'three';
import { areaOf } from '../../sim/world/areas.ts';
import type { AreaState, ProjectileState, World } from '../../sim/world/types.ts';
import { isFlying } from './flight-fx.ts';
import { floorUp } from './terrain-lift.ts';

export const SKILL_LIGHTS = {
  slots: 8,
  mobileSlots: 4,
  lutSize: 64,
  falloffKnee: 4.5,
  verticalScale: 1.35,
  auraReach: 3.6,
  auraHeight: 1.35,
  fireAuraGain: 2.6,
  auraGain: 2.2,
  auraBreathRate: 3.0,
  auraBreathDepth: 0.09,
  flightRadius: 6.5,
  flightHeight: 1.35,
  flightGain: 4.4,
  birdRadius: 5.2,
  birdHeight: 1.25,
  birdGain: 3.2,
  maxProjectiles: 3,
  patchRadiusMin: 4.2,
  patchRadiusScale: 3.6,
  patchHeight: 1.0,
  patchGain: 2.8,
  patchFlickerRate: 11.0,
  patchFlickerDepth: 0.14,
} as const;

export interface SkillBounceLight {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly color: string;
  readonly strength: number;
}

export interface SkillLightUniforms {
  readonly uSkillLightLut: IUniform<DataTexture>;
  readonly uSkillLightPos: IUniform<Vector4[]>;
  readonly uSkillLightCol: IUniform<Vector4[]>;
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

export const SKILL_LIGHT_UNIFORMS: SkillLightUniforms = {
  uSkillLightLut: { value: buildSkillLightLut() },
  uSkillLightPos: { value: POSITIONS },
  uSkillLightCol: { value: COLORS },
  uSkillLightCount: { value: 0 },
};

export const SKILL_LIGHT_FRAGMENT_HEAD: string = [
  'uniform sampler2D uSkillLightLut;',
  `uniform vec4 uSkillLightPos[${SKILL_LIGHTS.slots}];`,
  `uniform vec4 uSkillLightCol[${SKILL_LIGHTS.slots}];`,
  'uniform float uSkillLightCount;',
].join('\n');

export const SKILL_LIGHT_FRAGMENT_BODY: string = [
  'if ( uSkillLightCount > 0.5 ) {',
  '  vec3 skillBounce = vec3( 0.0 );',
  `  for ( int slIndex = 0; slIndex < ${SKILL_LIGHTS.slots}; slIndex++ ) {`,
  '    if ( float( slIndex ) >= uSkillLightCount ) break;',
  '    vec4 slPos = uSkillLightPos[ slIndex ];',
  '    vec3 slDelta = vZoneLightWorld - slPos.xyz;',
  `    slDelta.y *= ${SKILL_LIGHTS.verticalScale.toFixed(2)};`,
  '    float slDist = length( slDelta ) * slPos.w;',
  '    if ( slDist < 1.0 ) {',
  '      float slTap = texture2D( uSkillLightLut, vec2( slDist, 0.5 ) ).r;',
  '      skillBounce += uSkillLightCol[ slIndex ].rgb * ( slTap * slTap * uSkillLightCol[ slIndex ].a );',
  '    }',
  '  }',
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

export function collectSkillLights(world: World, maxSlots: number = SKILL_LIGHTS.slots): SkillBounceLight[] {
  const limit: number = Math.max(0, Math.min(SKILL_LIGHTS.slots, maxSlots));
  const out: SkillBounceLight[] = [];
  if (limit === 0) return out;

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
  for (const shot of spreadPick(glowingShots, shotBudget, (projectile: ProjectileState) => projectile.pos)) {
    out.push({
      x: shot.pos.x,
      y: floorUp(shot.pos.x, SKILL_LIGHTS.birdHeight, shot.pos.z),
      z: shot.pos.z,
      radius: SKILL_LIGHTS.birdRadius,
      color: shot.skill.vfx.color,
      strength: SKILL_LIGHTS.birdGain * shot.skill.vfx.light,
    });
  }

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
      strength: SKILL_LIGHTS.patchGain * Math.max(0.35, patch.skill.vfx.light) * burnScale * fade * flicker,
    });
  }

  return out;
}

export function syncSkillLights(world: World, colorOf: (hex: string) => Color, maxSlots: number = SKILL_LIGHTS.slots): number {
  const lights: readonly SkillBounceLight[] = collectSkillLights(world, maxSlots);
  const count: number = Math.min(SKILL_LIGHTS.slots, lights.length);
  for (let index: number = 0; index < count; index += 1) {
    const light: SkillBounceLight | undefined = lights[index];
    const pos: Vector4 | undefined = POSITIONS[index];
    const col: Vector4 | undefined = COLORS[index];
    if (light === undefined || pos === undefined || col === undefined) continue;
    const tint: Color = colorOf(light.color);
    pos.set(light.x, light.y, light.z, 1 / Math.max(0.25, light.radius));
    col.set(tint.r, tint.g, tint.b, light.strength);
  }
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = count;
  return count;
}

export function clearSkillLights(): void {
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = 0;
}
