interface Point {
  readonly x: number;
  readonly z: number;
}

interface Threat {
  readonly pos: Point;
  readonly alive: boolean;
  readonly aggro: boolean;
  readonly def: { readonly boss: unknown };
}

export interface EncounterFrame extends Point {
  readonly widen: number;
}

export const FRAMING = {
  edge: 15,
  full: 10,
  bias: 0.27,
  limit: 1.85,
  start: 2.5,
  end: 8,
  widen: 0.12,
  rate: 3.7,
} as const;

export const CENTRED: EncounterFrame = { x: 0, z: 0, widen: 0 };

function ease(value: number, from: number, to: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function encounterFrame(hero: Point, foes: readonly Threat[]): EncounterFrame {
  let nearest: Point | null = null;
  let distance: number = FRAMING.edge;
  for (const foe of foes) {
    if (!foe.alive || !foe.aggro || foe.def.boss === null) continue;
    const range: number = Math.hypot(foe.pos.x - hero.x, foe.pos.z - hero.z);
    if (range >= distance) continue;
    distance = range;
    nearest = foe.pos;
  }
  if (nearest === null || distance === 0) return CENTRED;
  const influence: number = 1 - ease(distance, FRAMING.full, FRAMING.edge);
  const bias: number = Math.min(FRAMING.bias, FRAMING.limit / distance) * influence;
  return { x: (nearest.x - hero.x) * bias, z: (nearest.z - hero.z) * bias, widen: FRAMING.widen * influence * ease(distance, FRAMING.start, FRAMING.end) };
}

export function settleFrame(current: EncounterFrame, target: EncounterFrame, dt: number): EncounterFrame {
  if (current === target) return current;
  const t: number = -Math.expm1(-FRAMING.rate * dt);
  return { x: current.x + (target.x - current.x) * t, z: current.z + (target.z - current.z) * t, widen: current.widen + (target.widen - current.widen) * t };
}
