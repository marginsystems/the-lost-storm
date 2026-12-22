export const VAULT_MOTION = {
  seconds: 1.5,
  sink: 1,
  bondsDrop: 0.42,
  shackle: { from: 0, to: 0.2, slide: 0.1, swing: 0.95 },
  bonds: { from: 0.18, to: 0.42 },
  lock: { from: 0.16, to: 0.68, rise: 0.75, turns: Math.PI * 2, yaw: -0.65 },
  drum: { from: 0.3, to: 1 },
  rest: { x: 0, y: 1.28, z: 0.06, pitch: 0.42 },
  fallen: { x: 0.95, y: 0.19, z: 2.02, pitch: 0.05 },
  pulse: { rate: 3, low: 1.1, swing: 0.5, flare: 2.6, spent: 0.1 },
} as const;

export interface VaultPose {
  readonly sink: number;
  readonly bonds: number;
  readonly slide: number;
  readonly swing: number;
  readonly lock: { readonly x: number; readonly y: number; readonly z: number; readonly pitch: number; readonly yaw: number };
}

function eased(progress: number, span: { readonly from: number; readonly to: number }): number {
  const t: number = Math.min(1, Math.max(0, (progress - span.from) / (span.to - span.from)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

export function vaultPose(progress: number): VaultPose {
  const { rest, fallen, lock, shackle } = VAULT_MOTION;
  const loose: number = eased(progress, shackle);
  const thrown: number = eased(progress, lock);
  return {
    sink: VAULT_MOTION.sink * eased(progress, VAULT_MOTION.drum),
    bonds: VAULT_MOTION.bondsDrop * eased(progress, VAULT_MOTION.bonds),
    slide: shackle.slide * loose,
    swing: shackle.swing * loose,
    lock: {
      x: mix(rest.x, fallen.x, thrown),
      y: mix(rest.y, fallen.y, thrown) + lock.rise * 4 * thrown * (1 - thrown),
      z: mix(rest.z, fallen.z, thrown),
      pitch: mix(rest.pitch, fallen.pitch + lock.turns, thrown),
      yaw: lock.yaw * thrown,
    },
  };
}

export function vaultHeat(progress: number, time: number): number {
  const { pulse } = VAULT_MOTION;
  const burning: number = pulse.low + pulse.swing * Math.sin(time * pulse.rate);
  return mix(burning, pulse.spent, eased(progress, VAULT_MOTION.drum)) + pulse.flare * Math.sin(Math.PI * eased(progress, VAULT_MOTION.lock));
}
