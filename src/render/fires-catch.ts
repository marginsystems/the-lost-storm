import { ZONE_LIGHT, ZONE_LIGHT_UNIFORMS } from './zone-light-bake.ts';

interface CatchTuning {
  readonly embers: number;
  readonly hold: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly longestStep: number;
  readonly still: number;
}

export const FIRES_CATCH: CatchTuning = {
  embers: 0.14,
  hold: 0.22,
  stiffness: 30,
  damping: 6.6,
  longestStep: 1 / 30,
  still: 0.003,
};

interface FireState {
  share: number;
  speed: number;
  hold: number;
}

const fires: FireState = { share: 1, speed: 0, hold: 0 };

function show(): number {
  ZONE_LIGHT_UNIFORMS.uZoneLightGains.value.z = ZONE_LIGHT.poolGain * fires.share;
  return fires.share;
}

export function catchFires(): void {
  fires.share = FIRES_CATCH.embers;
  fires.speed = 0;
  fires.hold = FIRES_CATCH.hold;
  show();
}

export function stepFires(dt: number): number {
  if (fires.share === 1 && fires.speed === 0) return 1;
  const step: number = Math.min(FIRES_CATCH.longestStep, Math.max(0, dt));
  if (fires.hold > 0) {
    fires.hold -= step;
    return show();
  }
  fires.speed += ((1 - fires.share) * FIRES_CATCH.stiffness - fires.speed * FIRES_CATCH.damping) * step;
  fires.share += fires.speed * step;
  if (Math.abs(1 - fires.share) < FIRES_CATCH.still && Math.abs(fires.speed) < FIRES_CATCH.still) {
    fires.share = 1;
    fires.speed = 0;
  }
  return show();
}
