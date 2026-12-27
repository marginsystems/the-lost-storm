import type { Scene } from 'three';
import type { PlayerState } from '../../sim/world/types.ts';
import type { BladeRig } from './blade-sampler.ts';
import { createSpinRibbon, type SpinRibbon } from './spin-ribbon.ts';
import { holdSpinLight } from './skill-lights.ts';
import { SPIN_CLIPS } from './spin-clips.ts';

export interface SpinBlade {
  pose(dt: number, spinning: boolean, hero: PlayerState): void;
  step(dt: number, visible: boolean): void;
  clear(): void;
  dispose(): void;
}

export function createSpinBlade(scene: Scene, rig: BladeRig): SpinBlade {
  let ribbon: SpinRibbon | null = null;
  let bladeColor: string | null = null;
  let owner: PlayerState | null = null;
  let fuel: number = 0;
  const unlight = (): void => {
    if (owner !== null) holdSpinLight(owner, null);
    owner = null;
    bladeColor = null;
    fuel = 0;
  };
  return {
    pose(dt: number, spinning: boolean, hero: PlayerState): void {
      if (owner !== null && hero !== owner) {
        ribbon?.clear();
        unlight();
      }
      if (spinning && hero.action !== null) {
        ribbon ??= createSpinRibbon(scene, rig);
        owner = hero;
        bladeColor = hero.action.skill.vfx.color;
        fuel = 1;
      } else if (bladeColor !== null) {
        fuel = hero.alive && (hero.action === null || hero.action.phase === 'recovery') ? Math.max(0, fuel - dt / SPIN_CLIPS.recover) : 0;
        if (fuel <= 0) bladeColor = null;
      }
    },
    step(dt: number, visible: boolean): void {
      if (ribbon !== null) {
        if (!visible) ribbon.clear();
        else ribbon.step(dt, bladeColor !== null, bladeColor ?? '', fuel * fuel * (3 - 2 * fuel));
        if (owner !== null) holdSpinLight(owner, ribbon.light());
      }
    },
    clear(): void {
      ribbon?.clear();
      unlight();
    },
    dispose(): void {
      unlight();
      ribbon?.dispose();
      ribbon = null;
    },
  };
}
