import type { Vector3 } from 'three';
import { easeInOut } from './motion-blend.ts';

const STRIKE = {
  cut: { gather: 0.58, reach: 0.27, bias: 1.04, load: [-0.105, -0.285, 0.085], through: [0.125, 0.24, -0.11] },
  returnCut: { gather: 0.54, reach: 0.25, bias: 0.94, load: [-0.088, 0.245, -0.09], through: [0.11, -0.265, 0.092] },
  finish: { gather: 0.63, reach: 0.31, bias: 1.18, load: [-0.144, -0.23, 0.142], through: [0.165, 0.215, -0.127] },
  overhead: { gather: 0.64, reach: 0.32, bias: 1.26, load: [-0.205, -0.115, 0.054], through: [0.21, 0.095, -0.08] },
  spell: { gather: 0.66, reach: 0.23, bias: 1.12, load: [-0.138, -0.19, -0.092], through: [0.156, 0.122, 0.065] },
  shot: { gather: 0.52, reach: 0.19, bias: 0.68, load: [0.058, -0.065, -0.024], through: [-0.103, 0.052, 0.036] },
} as const;

const WEIGHT = {
  settle: 0.28,
  fullWindup: 0.16,
  fullRecovery: 0.15,
} as const;

export type Strike = typeof STRIKE[keyof typeof STRIKE];

export function heroStrike(animation: string): Strike | null {
  if (animation === 'attack_b') return STRIKE.returnCut;
  if (animation === 'attack_c') return STRIKE.finish;
  if (animation === 'attack' || animation.startsWith('attack_') || animation === 'sweep') return STRIKE.cut;
  if (animation === 'slam' || animation.startsWith('slam_')) return STRIKE.overhead;
  if (animation === 'shoot' || animation.startsWith('shoot_')) return STRIKE.shot;
  if (animation === 'cast' || (animation.startsWith('cast_') && !animation.startsWith('cast_dodge_'))) return STRIKE.spell;
  return null;
}

export function strikeBias(strike: Strike | null, rate: number, limit: number): number | undefined {
  return strike === null ? undefined : Math.min(strike.bias, Math.max(0, limit / rate - 1));
}

export function strikeTurn(out: Vector3, strike: Strike | null, elapsed: number, contact: number, recovery: number): void {
  const end: number = Math.min(WEIGHT.settle, recovery);
  if (strike === null || contact <= 0 || elapsed >= contact + end) {
    out.setScalar(0);
    return;
  }
  if (elapsed < contact) {
    const at: number = elapsed / contact;
    const release: number = (at - strike.gather) / (1 - strike.gather);
    const load: number = release <= 0 ? easeInOut(at / strike.gather) : 1 - release * release;
    out.fromArray(strike.load).multiplyScalar(load * Math.min(1, contact / WEIGHT.fullWindup));
    return;
  }
  const at: number = (elapsed - contact) / end;
  const drive: number = at / strike.reach;
  const swing: number = drive < 1 ? drive * (2 - drive) : 1 - easeInOut((at - strike.reach) / (1 - strike.reach));
  out.fromArray(strike.through).multiplyScalar(swing * Math.min(1, end / WEIGHT.fullRecovery));
}
