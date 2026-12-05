import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { TurnSpare } from './root-turn.ts';
import { turnInWorld } from './root-turn.ts';

export const RUNNING_LEAN = { minSpeed: 2.3, fullTurnRate: 8, radians: 0.11 } as const;

export interface RunningLean {
  restore(): void;
  apply(enabled: boolean, running: boolean, from: number, heading: number, dt: number): void;
}

export function createRunningLean(chest: Object3D): RunningLean {
  const lean: Spring = { value: 0, velocity: 0, target: 0 };
  const axis: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const beneath: Quaternion = new Quaternion();
  let applied: boolean = false;
  return {
    restore(): void {
      if (!applied) return;
      chest.quaternion.copy(beneath);
      applied = false;
    },
    apply(enabled: boolean, running: boolean, from: number, heading: number, dt: number): void {
      if (!enabled) {
        lean.value = lean.velocity = lean.target = 0;
        return;
      }
      if (dt > 0) {
        const rate: number = running ? angleBetween(from, heading) / (dt * RUNNING_LEAN.fullTurnRate) : 0;
        springTo(lean, -Math.max(-1, Math.min(1, rate)) * RUNNING_LEAN.radians);
        stepSpring(lean, dt);
      }
      if (lean.value === 0) return;
      beneath.copy(chest.quaternion);
      axis.set(Math.sin(heading), 0, Math.cos(heading));
      turnInWorld(chest, axis, Math.max(-RUNNING_LEAN.radians, Math.min(RUNNING_LEAN.radians, lean.value)), spare);
      applied = true;
    },
  };
}
