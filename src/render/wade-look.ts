export const WADE_LOOK = {
  depth: 0.34,
  heightShare: 0.2,
  stiffness: 170,
  damping: 21,
  settle: 0.002,
  maxStep: 1 / 120,
} as const;

export interface Wading {
  value: number;
  speed: number;
}

export function wadeDepth(height: number): number {
  return Math.min(WADE_LOOK.depth, Math.max(0, height) * WADE_LOOK.heightShare);
}

export function stepWade(wading: Wading, target: number, dt: number): void {
  let left: number = Math.max(0, dt);
  while (left > 0) {
    const step: number = Math.min(left, WADE_LOOK.maxStep);
    wading.speed += (WADE_LOOK.stiffness * (target - wading.value) - WADE_LOOK.damping * wading.speed) * step;
    wading.value += wading.speed * step;
    left -= step;
  }
  if (Math.abs(target - wading.value) < WADE_LOOK.settle && Math.abs(wading.speed) < WADE_LOOK.settle) {
    wading.value = target;
    wading.speed = 0;
  }
}

export function waded(wading: Wading): boolean {
  return wading.value === 0 && wading.speed === 0;
}
