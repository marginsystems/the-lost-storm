import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { TurnSpare } from './root-turn.ts';
import { turnInWorld } from './root-turn.ts';

export const RUNNING_LEAN = {
  minSpeed: 2.3,
  fullTurnRate: 8,
  radians: 0.11,
  twist: 0.65,
  fullSpeed: 6.4,
  brakeTime: 0.115,
  drive: 0.032,
  follow: 0.115,
  forward: 0.047,
  transfer: 0.28,
  rest: 0.001,
} as const;

export interface RunningLean {
  restore(): void;
  apply(enabled: boolean, speed: number, from: number, heading: number, dt: number, stoppingIn?: number, carry?: number): void;
}

export function createRunningLean(chest: Object3D): RunningLean {
  const lean: Spring = { value: 0, velocity: 0, target: 0 };
  const axis: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const beneath: Quaternion = new Quaternion();
  let drive: number = 0;
  let follow: number = 0;
  let applied: boolean = false;
  return {
    restore(): void {
      if (!applied) return;
      chest.quaternion.copy(beneath);
      applied = false;
    },
    apply(enabled: boolean, speed: number, from: number, heading: number, dt: number, stoppingIn: number = Infinity, carry: number = 0): void {
      if (!enabled && carry <= 0) {
        drive = follow = 0;
        lean.value = lean.velocity = lean.target = 0;
        return;
      }
      if (enabled && dt > 0) {
        const target: number = Math.min(1, speed / RUNNING_LEAN.fullSpeed) * Math.min(1, stoppingIn / RUNNING_LEAN.brakeTime);
        drive += (target - drive) * -Math.expm1(-dt / RUNNING_LEAN.drive);
        follow += (target - follow) * -Math.expm1(-dt / RUNNING_LEAN.follow);
        const rate: number = speed >= RUNNING_LEAN.minSpeed ? angleBetween(from, heading) / (dt * RUNNING_LEAN.fullTurnRate) : 0;
        springTo(lean, -Math.max(-1, Math.min(1, rate)) * RUNNING_LEAN.radians);
        stepSpring(lean, dt);
      }
      const weight: number = enabled ? 1 : carry;
      const pitch: number = weight * (drive * RUNNING_LEAN.forward + (drive - follow) * RUNNING_LEAN.transfer);
      const bank: number = weight * Math.max(-RUNNING_LEAN.radians, Math.min(RUNNING_LEAN.radians, lean.value));
      if (bank === 0 && Math.abs(pitch) < RUNNING_LEAN.rest) return;
      beneath.copy(chest.quaternion);
      const sin: number = Math.sin(heading);
      const cos: number = Math.cos(heading);
      axis.set(pitch * cos + bank * sin, -bank * RUNNING_LEAN.twist, bank * cos - pitch * sin);
      const angle: number = axis.length();
      turnInWorld(chest, axis.normalize(), angle, spare);
      applied = true;
    },
  };
}
