import { Color } from 'three';
import type { TerrainBlend } from '../../sim/content/terrain-types.ts';
import type { Content, GlowLit, ZoneDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { surfaceAt } from '../../sim/world/ground-surface.ts';
import type { World } from '../../sim/world/types.ts';
import { blendShare } from './ground-terrain.ts';
import type { LavaField } from './lava-field.ts';
import { lavaField, veinDepth } from './lava-field.ts';
import { LAVA, pressLava, shoreReach } from './lava-liquid.ts';
import type { ParticleSystem } from './particles.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

export const LAVA_FOOT = {
  sole: 0.14,
  sound: 'lava',
  strength: { vein: 0.85, pool: 1 },
  embers: {
    color: new Color(2.4, 0.72, 0.12),
    height: 0.05,
    count: 5,
    speed: { min: 0.15, max: 0.6 },
    lift: { min: 0.7, max: 1.7 },
    life: { min: 0.45, max: 0.95 },
    size: { min: 0.05, max: 0.11 },
    gravity: 1.3,
    drag: 1.4,
    spread: Math.PI * 2,
    jitter: 0.22,
  },
} as const;

export type LavaUnderfoot = 'none' | 'vein' | 'pool';

function litBy(content: Content, surface: string | null): GlowLit | null {
  return surface === null ? null : (content.surfaces.get(surface)?.glow?.lit ?? null);
}

export function lavaUnderfoot(content: Content, zone: ZoneDef, at: Vec2, field: () => LavaField = lavaField): LavaUnderfoot {
  const ground: GlowLit | null = litBy(content, surfaceAt(zone, at.x, at.z));
  if (ground === 'pool') return 'pool';
  let crust: number = ground === 'vein' ? 1 : 0;
  let pool: number = LAVA.dry;
  zone.terrain?.blends.forEach((blend: TerrainBlend, salt: number): void => {
    const lit: GlowLit | null = litBy(content, blend.surface);
    if (lit !== 'vein' && lit !== 'pool') return;
    const share: number = blendShare(zone, blend, salt, at.x, at.z);
    if (lit === 'vein') crust = Math.max(crust, share);
    else pool = Math.max(pool, (share - LAVA.poolCut) * LAVA.poolReach);
  });
  if (pool + LAVA.bankReach / 2 > -LAVA_FOOT.sole && pool + shoreReach(at.x, at.z) > -LAVA_FOOT.sole) return 'pool';
  if (crust < LAVA.leastCrust) return 'none';
  return veinDepth(field(), at.x, at.z, crust) > -LAVA_FOOT.sole ? 'vein' : 'none';
}

export function lavaStepGround(world: World, at: Vec2): string | null {
  const { zone, content } = world;
  if (litBy(content, surfaceAt(zone, at.x, at.z)) === 'pool') return null;
  return lavaUnderfoot(content, zone, at) === 'none' ? null : LAVA_FOOT.sound;
}

export function lavaFootfall(particles: Pick<ParticleSystem, 'burst'>, world: World, at: Vec2, stride: Vec2, reduced: boolean): boolean {
  const under: LavaUnderfoot = lavaUnderfoot(world.content, world.zone, at);
  if (under === 'none') return false;
  pressLava(at.x, at.z, GLOW_CLOCK.value, LAVA_FOOT.strength[under]);
  if (reduced) return true;
  const e = LAVA_FOOT.embers;
  particles.burst({ x: at.x, y: e.height, z: at.z, count: e.count, color: e.color, speed: e.speed, lift: e.lift, life: e.life, size: e.size, gravity: e.gravity, drag: e.drag, dirX: -stride.x, dirZ: -stride.z, spread: e.spread, jitter: e.jitter });
  return true;
}
