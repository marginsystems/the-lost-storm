import { Color } from 'three';
import { surfaceAt } from '../../sim/world/ground-surface.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { lavaFootfall } from './lava-steps.ts';
import type { ParticleSystem } from './particles.ts';
import { stillFootfall } from './still-steps.ts';

const LOOSE: ReadonlySet<string> = new Set(['cave_gravel', 'crag_ground', 'dirt', 'mud', 'silt', 'worn_path']);
const FOOTFALL = {
  dry: new Color(0x554338),
  damp: new Color(0x35434a),
  wetFrom: 0.25,
  count: 4,
  height: 0.08,
  speed: { min: 0.22, max: 0.65 },
  lift: { min: 0.15, max: 0.4 },
  life: { min: 0.18, max: 0.34 },
  size: { min: 0.16, max: 0.28 },
  gravity: 1,
  drag: 3,
  spread: 2.1,
  jitter: 0.28,
} as const;

export function footfallAt(
  particles: Pick<ParticleSystem, 'burst'>,
  world: World,
  pos: { readonly x: number; readonly z: number },
  stride: { readonly x: number; readonly z: number },
  reduced: boolean,
): void {
  if (lavaFootfall(particles, world, pos, stride, reduced) || stillFootfall(particles, world, pos, stride, reduced) || reduced) return;
  const { x, z } = pos;
  const surface: string | null = surfaceAt(world.zone, x, z);
  if (surface === null || !LOOSE.has(surface)) return;
  const damp: boolean = world.zone.weather.wet >= FOOTFALL.wetFrom || surface === 'mud' || surface === 'silt';
  particles.burst({
    x, y: FOOTFALL.height, z,
    count: FOOTFALL.count,
    color: damp ? FOOTFALL.damp : FOOTFALL.dry,
    speed: FOOTFALL.speed,
    lift: FOOTFALL.lift,
    life: FOOTFALL.life,
    size: FOOTFALL.size,
    gravity: FOOTFALL.gravity,
    drag: FOOTFALL.drag,
    dirX: -stride.x,
    dirZ: -stride.z,
    spread: FOOTFALL.spread,
    jitter: FOOTFALL.jitter,
  });
}

export function heroFootfall(particles: Pick<ParticleSystem, 'burst'>, world: World, event: Extract<WorldEvent, { type: 'hero_step' }>, reduced: boolean): void {
  if (event.hero !== world.player.id || event.stride === null) return;
  footfallAt(particles, world, event.pos, event.stride, reduced);
}
