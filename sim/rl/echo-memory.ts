import { isFields } from '../content/read.ts';
import { WEAPON_KINDS, type WeaponKind } from '../content/item-types.ts';
import { clamp } from '../math.ts';

const LEARNING = {
  version: 1, cap: 0.15, rate: 0.09, decay: 0.965, limit: 1, general: 0.55,
  precision: 10000, maxLessons: 1000000,
  features: ['focus', 'guard', 'near', 'reach', 'flank'],
} as const;

export type Tactics = Record<(typeof LEARNING.features)[number], number>;

export interface EchoMemory {
  readonly version: 1;
  readonly lessons: number;
  readonly shared: Tactics;
  readonly weapons: Partial<Record<WeaponKind, Tactics>>;
}

const ZERO: Tactics = { focus: 0, guard: 0, near: 0, reach: 0, flank: 0 };

function readWeights(raw: unknown): Tactics | null {
  if (!isFields(raw)) return null;
  const weights = { ...ZERO };
  for (const name of LEARNING.features) {
    const value = raw[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > LEARNING.limit) return null;
    weights[name] = value;
  }
  return weights;
}

export function readEchoMemory(raw: unknown): EchoMemory | undefined {
  if (!isFields(raw) || raw['version'] !== LEARNING.version) return undefined;
  const lessons = raw['lessons'];
  const shared = readWeights(raw['shared']);
  const rows = raw['weapons'];
  if (typeof lessons !== 'number' || !Number.isSafeInteger(lessons) || lessons < 1 || lessons > LEARNING.maxLessons || shared === null || !isFields(rows)) return undefined;
  const weapons: EchoMemory['weapons'] = {};
  for (const kind of WEAPON_KINDS) {
    const row = readWeights(rows[kind]);
    if (row !== null) weapons[kind] = row;
  }
  return { version: LEARNING.version, lessons, shared, weapons };
}

function predict(weights: Tactics, action: Tactics): number {
  return Math.tanh(weights.focus * action.focus + weights.guard * action.guard + weights.near * action.near
    + weights.reach * action.reach + weights.flank * action.flank);
}

function train(weights: Tactics, action: Tactics, reward: number): Tactics {
  const prediction = predict(weights, action);
  const gradient = (reward - prediction) * (1 - prediction * prediction);
  const next = { ...ZERO };
  for (const name of LEARNING.features) {
    const updated = LEARNING.decay * weights[name] + LEARNING.rate * gradient * action[name];
    next[name] = Math.round(clamp(updated, -LEARNING.limit, LEARNING.limit) * LEARNING.precision) / LEARNING.precision;
  }
  return next;
}

export function learnTactics(memory: EchoMemory | undefined, kind: WeaponKind, action: Tactics, reward: number): EchoMemory {
  return {
    version: LEARNING.version,
    lessons: Math.min(LEARNING.maxLessons, (memory?.lessons ?? 0) + 1),
    shared: train(memory?.shared ?? ZERO, action, reward),
    weapons: { ...memory?.weapons, [kind]: train(memory?.weapons[kind] ?? ZERO, action, reward) },
  };
}

export function personalScore(memory: EchoMemory, kind: WeaponKind, action: Tactics): number {
  const specific = predict(memory.weapons[kind] ?? ZERO, action);
  return LEARNING.cap * (LEARNING.general * predict(memory.shared, action) + (1 - LEARNING.general) * specific);
}
