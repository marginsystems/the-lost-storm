import type { Color } from 'three';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { wadeOf } from '../../sim/world/wade.ts';
import type { ActorView } from './actor-view.ts';
import { countShadeOf, type CountShade } from './count-look.ts';
import { createFallenSight, FALLEN_SIGHT, type FallenSight } from './fallen-sight.ts';
import { stepShade, type ShadeMotion } from './shadow-shade.ts';
import { SOAK_COLOR, SOAK_LOOK, soakDried, soakedFor, stepSoak, type Soaking } from './soak-look.ts';
import { stepWade, waded, wadeDepth, type Wading } from './wade-look.ts';

interface CountedShade {
  readonly motion: ShadeMotion;
  color: Color;
}

export type ShadedRig = Pick<ActorView['rig'], 'setShade'> & Partial<Pick<ActorView['rig'], 'setFade'>>;

export interface MonsterTints {
  soak(monsterId: number, duration: number): void;
  shade(world: World, monster: MonsterState, rig: ShadedRig, dt: number, height?: number): void;
  sink(world: World, monster: MonsterState, height: number, dt: number): number;
  forget(monsterId: number): void;
  clear(): void;
}

export function createMonsterTints(): MonsterTints {
  const soaks: Map<number, Soaking> = new Map<number, Soaking>();
  const wades: Map<number, Wading> = new Map<number, Wading>();
  const countShades: Map<number, CountedShade> = new Map<number, CountedShade>();
  const sight: FallenSight = createFallenSight();
  return {
    soak(monsterId: number, duration: number): void {
      soakedFor(soaks, monsterId, duration);
    },
    shade(world: World, monster: MonsterState, rig: ShadedRig, dt: number, height: number = FALLEN_SIGHT.height): void {
      const shown: number | null = sight.shown(world, monster, height, dt);
      if (shown !== null) rig.setFade?.(shown);
      const soaking: Soaking | undefined = soaks.get(monster.id);
      if (soaking !== undefined) {
        const wetness: number = stepSoak(soaking, dt);
        rig.setShade(SOAK_COLOR, wetness * SOAK_LOOK.tint, false, wetness);
      }
      if (soaking !== undefined && soakDried(soaking)) soaks.delete(monster.id);
      const wanted: CountShade | null = countShadeOf(world, monster);
      const counted: CountedShade | undefined = countShades.get(monster.id) ?? (wanted === null ? undefined : { motion: { value: 0, speed: 0 }, color: wanted.color });
      if (counted === undefined) return;
      if (wanted !== null) counted.color = wanted.color;
      stepShade(counted.motion, wanted?.mix ?? 0, dt);
      if (soaking === undefined) rig.setShade(counted.color, counted.motion.value, false, 0);
      if (wanted === null && counted.motion.value === 0) countShades.delete(monster.id);
      else countShades.set(monster.id, counted);
    },
    sink(world: World, monster: MonsterState, height: number, dt: number): number {
      const wanted: number = wadeOf(world, monster) === null ? 0 : 1;
      const wading: Wading | undefined = wades.get(monster.id) ?? (wanted === 0 ? undefined : { value: 0, speed: 0 });
      if (wading === undefined) return 0;
      stepWade(wading, wanted, dt);
      if (waded(wading)) wades.delete(monster.id);
      else wades.set(monster.id, wading);
      return wading.value * wadeDepth(height);
    },
    forget(monsterId: number): void {
      soaks.delete(monsterId);
      wades.delete(monsterId);
      countShades.delete(monsterId);
      sight.forget(monsterId);
    },
    clear(): void {
      soaks.clear();
      wades.clear();
      countShades.clear();
      sight.clear();
    },
  };
}
