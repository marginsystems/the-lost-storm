import { networkValue, readNetwork, trainNetwork, type EchoNetwork } from './echo-network.ts';
import { isFields } from '../content/read.ts';
import { WEAPON_KINDS, type WeaponKind } from '../content/item-types.ts';
import { clamp } from '../math.ts';

const LEARNING = {
  version: 1, initial: 0.15, veteran: 0.35, halfLife: 100, rate: 0.09, decay: 0.965, limit: 1, general: 0.55,
  habitRate: 0.2, imitation: 0.15, interval: 10, precision: 10000, maxLessons: 1000000,
  features: ['focus', 'guard', 'near', 'reach', 'flank'],
} as const;

export type Tactics = Record<(typeof LEARNING.features)[number], number>;

interface Habit {
  readonly guard: number;
  readonly samples: number;
}

interface TrainingState {
  readonly habit?: Habit;
  readonly network?: EchoNetwork;
  readonly lessons: number;
  readonly shared: Tactics;
  readonly weapons: Partial<Record<WeaponKind, Tactics>>;
}

export interface EchoMemory extends TrainingState {
  readonly version: 1;
  readonly checkpoint?: TrainingState;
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

function readHabit(raw: unknown): Habit | undefined {
  if (!isFields(raw)) return undefined;
  const guard = raw['guard'];
  const samples = raw['samples'];
  return typeof guard === 'number' && Math.abs(guard) <= 1 && typeof samples === 'number' && Number.isSafeInteger(samples) && samples > 0 && samples <= LEARNING.maxLessons
    ? { guard, samples } : undefined;
}

function readTraining(raw: unknown): TrainingState | undefined {
  if (!isFields(raw)) return undefined;
  const lessons = raw['lessons'];
  const shared = readWeights(raw['shared']);
  const rows = raw['weapons'];
  if (typeof lessons !== 'number' || !Number.isSafeInteger(lessons) || lessons < 0 || lessons > LEARNING.maxLessons || shared === null || !isFields(rows)) return undefined;
  const weapons: EchoMemory['weapons'] = {};
  for (const kind of WEAPON_KINDS) {
    const row = readWeights(rows[kind]);
    if (row !== null) weapons[kind] = row;
  }
  const network = readNetwork(raw['network'], lessons);
  const habit = readHabit(raw['habit']);
  return { lessons, shared, weapons, ...(habit === undefined || habit.samples > lessons ? {} : { habit }), ...(network === undefined ? {} : { network }) };
}

export function readEchoMemory(raw: unknown): EchoMemory | undefined {
  if (!isFields(raw) || raw['version'] !== LEARNING.version) return undefined;
  const state = readTraining(raw);
  if (state === undefined || state.lessons === 0) return undefined;
  const checkpoint = readTraining(raw['checkpoint']);
  const memory: EchoMemory = { version: LEARNING.version, ...state };
  return checkpoint !== undefined && checkpoint.lessons < state.lessons && state.lessons - checkpoint.lessons <= LEARNING.interval
    ? { ...memory, checkpoint } : memory;
}

function predict(weights: Tactics, action: Tactics): number {
  return Math.tanh(weights.focus * action.focus + weights.guard * action.guard + weights.near * action.near
    + weights.reach * action.reach + weights.flank * action.flank);
}

function train(weights: Tactics, action: Tactics, reward: number, weight: number): Tactics {
  const prediction = predict(weights, action);
  const gradient = (reward - prediction) * (1 - prediction * prediction);
  const next = { ...ZERO };
  for (const name of LEARNING.features) {
    const updated = (1 - weight * (1 - LEARNING.decay)) * weights[name] + weight * LEARNING.rate * gradient * action[name];
    next[name] = Math.round(clamp(updated, -LEARNING.limit, LEARNING.limit) * LEARNING.precision) / LEARNING.precision;
  }
  return next;
}

export function learnTactics(memory: EchoMemory | undefined, kind: WeaponKind, action: Tactics, reward: number, playerGuard?: number, weight: number = 1): EchoMemory {
  const prior = memory?.habit;
  const guard = prior?.guard ?? 0;
  const habit = playerGuard === undefined ? prior : {
    guard: guard + LEARNING.habitRate * (playerGuard - guard),
    samples: Math.min(LEARNING.maxLessons, (prior?.samples ?? 0) + 1),
  };
  const lessons = memory?.lessons ?? 0;
  const checkpoint: TrainingState = memory?.checkpoint !== undefined && lessons - memory.checkpoint.lessons < LEARNING.interval
    ? memory.checkpoint
    : { lessons, ...(prior === undefined ? {} : { habit: prior }), ...(memory?.network === undefined ? {} : { network: memory.network }), shared: memory?.shared ?? { ...ZERO }, weapons: memory?.weapons ?? {} };
  return {
    ...(lessons < LEARNING.maxLessons ? { checkpoint } : {}),
    version: LEARNING.version,
    lessons: Math.min(LEARNING.maxLessons, lessons + 1),
    ...(habit === undefined ? {} : { habit }),
    network: trainNetwork(memory?.network, kind, action, reward, LEARNING.general, weight),
    shared: train(memory?.shared ?? ZERO, action, reward, weight),
    weapons: { ...memory?.weapons, [kind]: train(memory?.weapons[kind] ?? ZERO, action, reward, weight) },
  };
}

function learnedValue(memory: TrainingState, kind: WeaponKind, action: Tactics): number {
  const specific = predict(memory.weapons[kind] ?? ZERO, action);
  const baseline = LEARNING.general * predict(memory.shared, action) + (1 - LEARNING.general) * specific;
  const outcome = memory.network === undefined ? baseline : networkValue(memory.network, kind, action, LEARNING.general, baseline);
  const imitation = (memory.habit?.guard ?? 0) * action.guard;
  return outcome + LEARNING.imitation * imitation * (1 - Math.abs(outcome));
}

export function personalScore(memory: EchoMemory, kind: WeaponKind, action: Tactics): number {
  const experience = memory.lessons / (memory.lessons + LEARNING.halfLife);
  const influence = LEARNING.initial + experience * (LEARNING.veteran - LEARNING.initial);
  return influence * learnedValue(memory, kind, action);
}

export function tacticPreference(state: TrainingState, kind: WeaponKind, feature: keyof Tactics): number {
  const action: Tactics = { ...ZERO, [feature]: 1 };
  return learnedValue(state, kind, action) / Math.tanh(LEARNING.limit);
}
