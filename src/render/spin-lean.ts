import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';

export interface SpinLean {
  aim(amount: number, heading: number): void;
  step(dt: number, spinning: boolean): void;
  pitch(yaw: number): number;
  roll(yaw: number): number;
}

export function createSpinLean(): SpinLean {
  const leanX: Spring = { value: 0, velocity: 0, target: 0 };
  const leanZ: Spring = { value: 0, velocity: 0, target: 0 };
  return {
    aim(amount: number, heading: number): void {
      leanX.target = amount * Math.sin(heading);
      leanZ.target = amount * Math.cos(heading);
    },
    step(dt: number, spinning: boolean): void {
      springTo(leanX, spinning ? leanX.target : 0);
      springTo(leanZ, spinning ? leanZ.target : 0);
      stepSpring(leanX, dt);
      stepSpring(leanZ, dt);
    },
    pitch: (yaw: number): number => leanX.value * Math.sin(yaw) + leanZ.value * Math.cos(yaw),
    roll: (yaw: number): number => -(leanX.value * Math.cos(yaw) - leanZ.value * Math.sin(yaw)),
  };
}
