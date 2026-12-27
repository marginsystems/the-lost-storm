import { Color, Group, Scene } from 'three';
import type { Vec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import { createEffectKit, KIT_BUDGETS, type EffectKit, type KitBudget } from './effect-kit.ts';
import { disposeObject } from './effect-shapes.ts';
import type { Strokes } from './effects-strokes.ts';
import { createGhostWaves, type GhostWaves } from './ghost-wave.ts';
import { useStudioFloor } from './ground-decal.ts';
import type { ParticleSystem } from './particles.ts';
import { createProjectileViews, type ProjectileViews } from './projectile-views.ts';
import type { Spray } from './spark-spray.ts';

type Flash = (x: number, y: number, z: number, color: Color, intensity: number) => void;

export interface SkillVolley {
  readonly kit: EffectKit;
  step(world: World, dt: number): void;
  clear(): void;
  dispose(): void;
}

export function createSkillVolley(parent: Scene, particles: ParticleSystem, ring: Strokes['ring'], spray: Spray, flash: Flash): SkillVolley {
  const scene: Scene = new Scene();
  const sparks: Group = new Group();
  parent.add(scene, sparks);
  const kit: EffectKit = createEffectKit(sparks, particles, flash, (): KitBudget => KIT_BUDGETS.mobile);
  useStudioFloor(sparks);
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray });
  const shots: ProjectileViews = createProjectileViews({
    scene, kit, spray, waves, ring, flashLight: flash,
    colorOf: (hex: string): Color => new Color(hex),
    tintOf: (): null => null,
    landed: (): void => {},
    still: (): boolean => false,
  });
  const clear = (): void => {
    shots.clear();
    waves.clear();
    kit.clear();
  };
  return {
    kit, clear,
    step(world: World, dt: number): void {
      for (const event of world.events) {
        if (event.type === 'projectile_spawn') shots.spawn(event.projectile, world);
        if (event.type === 'projectile_end') shots.end(event, world);
      }
      shots.update(dt, world);
      waves.update(dt, (): Vec2 => world.player.pos);
      if (scene.children.length > 0) useStudioFloor(scene);
      kit.update(dt);
    },
    dispose(): void {
      clear();
      scene.removeFromParent();
      disposeObject(sparks);
    },
  };
}
