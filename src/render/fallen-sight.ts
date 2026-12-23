import type { Vec2 } from '../../sim/math.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { CAMERA } from './iso-camera.ts';
import { stepShade, type ShadeMotion } from './shadow-shade.ts';

export const FALLEN_SIGHT = {
  left: 0.24,
  lies: 0.9,
  behind: 0.2,
  height: 1.9,
} as const;

const YAW: number = (CAMERA.yawDegrees * Math.PI) / 180;
const PITCH: number = (CAMERA.pitchDegrees * Math.PI) / 180;

export interface FallenSight {
  shown(world: World, monster: MonsterState, height: number, dt: number): number | null;
  forget(monsterId: number): void;
  clear(): void;
}

export function standsBefore(fallen: Vec2, body: Vec2, radius: number, height: number): boolean {
  const x: number = body.x - fallen.x;
  const z: number = body.z - fallen.z;
  const nearer: number = x * Math.sin(YAW) + z * Math.cos(YAW);
  const aside: number = Math.abs(x * Math.cos(YAW) - z * Math.sin(YAW));
  return nearer > -FALLEN_SIGHT.behind && nearer < height / Math.tan(PITCH) + FALLEN_SIGHT.lies && aside < radius + FALLEN_SIGHT.lies;
}

export function createFallenSight(): FallenSight {
  const motions: Map<number, ShadeMotion> = new Map<number, ShadeMotion>();
  return {
    shown(world: World, monster: MonsterState, height: number, dt: number): number | null {
      const inTheWay: boolean = !world.player.alive && monster.alive && standsBefore(world.player.pos, monster.pos, monster.radius, height);
      const motion: ShadeMotion | undefined = motions.get(monster.id) ?? (inTheWay ? { value: 0, speed: 0 } : undefined);
      if (motion === undefined) return null;
      stepShade(motion, inTheWay ? 1 : 0, dt);
      if (!inTheWay && motion.value === 0) motions.delete(monster.id);
      else motions.set(monster.id, motion);
      return 1 - motion.value * (1 - FALLEN_SIGHT.left);
    },
    forget(monsterId: number): void {
      motions.delete(monsterId);
    },
    clear(): void {
      motions.clear();
    },
  };
}
