import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';

export const TURN_STEP = {
  slowTurn: 4,
  fastTurn: 9,
  gait: 2.7,
  quicken: 1.9,
  roll: 0.17,
  pitch: 0.07,
  rest: 0.002,
} as const;

export interface TurnStep {
  readonly share: number;
  readonly roll: number;
  readonly pitch: number;
  step(dt: number, turned: number, walking: boolean): void;
}

export function turnShare(rate: number): number {
  const share: number = (Math.abs(rate) - TURN_STEP.slowTurn) / (TURN_STEP.fastTurn - TURN_STEP.slowTurn);
  return Math.sign(rate) * Math.min(1, Math.max(0, share));
}

export function createTurnStep(): TurnStep {
  const bank: Spring = { value: 0, velocity: 0, target: 0 };
  const clear = (): void => {
    bank.value = bank.velocity = bank.target = 0;
  };
  const share = (): number => Math.min(1, Math.abs(bank.value));
  return {
    get share(): number {
      return share();
    },
    get roll(): number {
      return -Math.min(1, Math.max(-1, bank.value)) * TURN_STEP.roll;
    },
    get pitch(): number {
      return share() * TURN_STEP.pitch;
    },
    step(dt: number, turned: number, walking: boolean): void {
      if (dt <= 0) return;
      springTo(bank, walking ? turnShare(turned / dt) : 0);
      stepSpring(bank, dt);
      if (bank.target === 0 && Math.abs(bank.value) < TURN_STEP.rest && Math.abs(bank.velocity) < TURN_STEP.rest) clear();
    },
  };
}
