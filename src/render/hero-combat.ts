import { Color, type Scene } from 'three';
import type { EmpowerLook } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import type { BladeSwing, BladeSwings } from './blade-swings.ts';
import type { ParticleSystem } from './particles.ts';
import { createSpinView, type SpinPose, type SpinView } from './spin-view.ts';
import { spinStyleFrom } from './spin-style.ts';
import { shadowOf, stepShade, veilOf, type ShadeMotion } from './shadow-shade.ts';
import type { VfxShadow } from '../../sim/content/vfx-types.ts';

export interface HeroCombatView extends ActorView {
  combat(dt: number, time: number, hero: PlayerState): void;
  clearCombat(): void;
}

export function withHeroCombat(view: ActorView, scene: Scene, particles: ParticleSystem | null, blades: BladeSwings | null = null): HeroCombatView {
  const spin: SpinView = createSpinView(scene, particles, spinStyleFrom(window.location.search));
  const shade: ShadeMotion = { value: 0, speed: 0 };
  const shadeColor: Color = new Color();
  const swing: BladeSwing | null = blades?.join(view.rig) ?? null;
  return {
    ...view,
    startAction(animation: string, windup: number, recovery: number): boolean {
      const started: boolean = view.startAction(animation, windup, recovery);
      if (started) swing?.begin(animation);
      return started;
    },
    interrupt(): void {
      view.interrupt();
      swing?.release();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      view.sync(dt, actor, options);
      swing?.step(dt);
    },
    combat(dt: number, time: number, hero: PlayerState): void {
      swing?.aim(hero.id, hero.action);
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
      swing?.clear();
      shade.value = 0;
      shade.speed = 0;
    },
    dispose(): void {
      spin.dispose();
      swing?.dispose();
      view.dispose();
    },
  };
}
