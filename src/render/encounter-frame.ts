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
  readonly velocity?: Point & { readonly widen: number };
}

export const FRAMING = {
  edge: 15,
  full: 10,
  bias: 0.415,
  limit: 3.35,
  start: 2.5,
  end: 8,
  widen: 0.12,
  rate: 8.4,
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
  const { rate } = FRAMING;
  const decay: number = Math.exp(-rate * dt);
  const velocity = current.velocity ?? CENTRED;
  const dx: number = (current.x - target.x) * rate + velocity.x;
  const dz: number = (current.z - target.z) * rate + velocity.z;
  const pull: number = (current.widen - target.widen) * rate + velocity.widen;
  return {
    x: target.x + (current.x - target.x + dx * dt) * decay,
    z: target.z + (current.z - target.z + dz * dt) * decay,
    widen: target.widen + (current.widen - target.widen + pull * dt) * decay,
    velocity: {
      x: (velocity.x - dx * rate * dt) * decay,
      z: (velocity.z - dz * rate * dt) * decay,
      widen: (velocity.widen - pull * rate * dt) * decay,
    },
  };
}
