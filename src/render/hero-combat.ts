import { Color, type Scene } from 'three';
import type { EmpowerLook } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { ActorView } from './actor-view.ts';
import type { ParticleSystem } from './particles.ts';
import { createSpinView, type SpinPose, type SpinView } from './spin-view.ts';
import { spinStyleFrom } from './spin-style.ts';
import { shadowOf, stepShade, veilOf, type ShadeMotion } from './shadow-shade.ts';
import type { VfxShadow } from '../../sim/content/vfx-types.ts';

export interface HeroCombatView extends ActorView {
  combat(dt: number, time: number, hero: PlayerState): void;
  clearCombat(): void;
}

export function withHeroCombat(view: ActorView, scene: Scene, particles: ParticleSystem | null): HeroCombatView {
  const spin: SpinView = createSpinView(scene, particles, spinStyleFrom(window.location.search));
  const shade: ShadeMotion = { value: 0, speed: 0 };
  const shadeColor: Color = new Color();
  return {
    ...view,
    combat(dt: number, time: number, hero: PlayerState): void {
      const spun: SpinPose = spin.step(dt, time, hero);
      view.spin(spun);
      const shadow: VfxShadow | null = shadowOf(hero);
      const veil: EmpowerLook | null = veilOf(hero.powers);
      if (shadow !== null) shadeColor.set(shadow.color);
      else if (veil !== null) shadeColor.set(veil.color);
      stepShade(shade, Math.max(shadow?.strength ?? 0, veil?.shade ?? 0), dt);
      view.rig.setShade(shadeColor, shade.value, true, 0);
    },
    clearCombat(): void {
      spin.clear();
      shade.value = 0;
      shade.speed = 0;
    },
    dispose(): void {
      spin.dispose();
      view.dispose();
    },
  };
}
