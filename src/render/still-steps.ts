import { Color } from 'three';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { distanceToCell, tileAtCell } from '../../sim/nav/layout.ts';
import type { World } from '../../sim/world/types.ts';
import type { ParticleSystem } from './particles.ts';
import { pressStill } from './still-water.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

export const STILL_FOOT = {
  wade: 0.8,
  clear: 1.4,
  drops: {
    color: new Color(0x6f8791),
    height: 0.06,
    count: 5,
    speed: { min: 0.3, max: 1 },
    lift: { min: 0.8, max: 1.7 },
    life: { min: 0.2, max: 0.36 },
    size: { min: 0.03, max: 0.07 },
    gravity: 9,
    drag: 0.8,
    spread: 2.4,
    jitter: 0.12,
  },
} as const;

export function inStillWater(content: Content, zone: ZoneDef, at: Vec2, reach: number): boolean {
  const size: number = zone.cellSize;
  const span: number = Math.ceil(reach / size);
  const column: number = Math.floor(at.x / size);
  const row: number = Math.floor(at.z / size);
  for (let r: number = row - span; r <= row + span; r += 1) {
    for (let c: number = column - span; c <= column + span; c += 1) {
      const surface: string | undefined = zone.floors[tileAtCell(zone, c, r)];
      if (surface !== undefined && content.surfaces.get(surface)?.still === true && distanceToCell(at.x, at.z, c, r, size) <= reach) return true;
    }
  }
  return false;
}

export function floatsOnWater(content: Content, zone: ZoneDef, piece: Vec2 & { readonly prop: string }): boolean {
  return content.props.get(piece.prop)?.groundPatch === true && inStillWater(content, zone, piece, STILL_FOOT.clear);
}

export function stillFootfall(particles: Pick<ParticleSystem, 'burst'>, world: World, at: Vec2, stride: Vec2, reduced: boolean): boolean {
  if (!inStillWater(world.content, world.zone, at, STILL_FOOT.wade)) return false;
  pressStill(at.x, at.z, GLOW_CLOCK.value);
  if (reduced) return true;
  const { height, ...drops } = STILL_FOOT.drops;
  particles.burst({ ...drops, x: at.x, y: height, z: at.z, dirX: stride.x, dirZ: stride.z });
  return true;
}
