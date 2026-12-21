import { isFields } from '../content/read.ts';
import { WEAPON_KINDS, type WeaponKind } from '../content/item-types.ts';
import { clamp } from '../math.ts';
import { createRng } from '../rng.ts';
import type { Tactics } from './echo-memory.ts';

const NET = {
  units: 12, inputs: ['focus', 'guard', 'near', 'reach', 'flank'], seed: 3734,
  spread: 0.55, rate: 0.08, limit: 2, precision: 1000000, warmup: 20, share: 0.6,
} as const;

const BIAS = NET.inputs.length;
const GENERAL = BIAS + 1;
const STRIDE = GENERAL + 1 + WEAPON_KINDS.length;
const SIZE = STRIDE * NET.units;

export interface EchoNetwork {
  readonly steps: number;
  readonly weights: readonly number[];
}

export function readNetwork(raw: unknown, lessons: number): EchoNetwork | undefined {
  if (!isFields(raw)) return undefined;
  const steps = raw['steps'];
  const values: unknown = raw['weights'];
  if (typeof steps !== 'number' || !Number.isInteger(steps) || steps < 1 || steps > Math.min(lessons, NET.warmup)) return undefined;
  if (!Array.isArray(values) || values.length !== SIZE) return undefined;
  const weights: number[] = [];
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > NET.limit) return undefined;
    weights.push(value);
  }
  return { steps, weights };
}

function initial(): number[] {
  const rng = createRng(NET.seed);
  return Array.from({ length: SIZE }, (_, index: number): number => index % STRIDE <= BIAS ? rng.range(-NET.spread, NET.spread) : 0);
}

function activation(weights: readonly number[], start: number, action: Tactics): number {
  return Math.tanh((weights[start + BIAS] ?? 0) + (weights[start] ?? 0) * action.focus
    + (weights[start + 1] ?? 0) * action.guard + (weights[start + 2] ?? 0) * action.near
    + (weights[start + 3] ?? 0) * action.reach + (weights[start + 4] ?? 0) * action.flank);
}

function output(weights: readonly number[], weapon: number, action: Tactics, general: number): number {
  let value = 0;
  for (let start = 0; start < SIZE; start += STRIDE) {
    const hidden = activation(weights, start, action) - Math.tanh(weights[start + BIAS] ?? 0);
    value += hidden * (general * (weights[start + GENERAL] ?? 0) + (1 - general) * (weights[start + weapon] ?? 0));
  }
  return Math.tanh(value);
}

function update(weight: number, change: number): number {
  return Math.round(clamp(weight + change, -NET.limit, NET.limit) * NET.precision) / NET.precision;
}

export function trainNetwork(previous: EchoNetwork | undefined, kind: WeaponKind, action: Tactics, reward: number, general: number, weight: number = 1): EchoNetwork {
  const weights = previous?.weights ?? initial();
  const next = weights.slice();
  const weapon = GENERAL + 1 + WEAPON_KINDS.indexOf(kind);
  const prediction = output(weights, weapon, action, general);
  const step = weight * NET.rate * (reward - prediction) * (1 - prediction * prediction);
  for (let start = 0; start < SIZE; start += STRIDE) {
    const active = activation(weights, start, action);
    const bias = weights[start + BIAS] ?? 0;
    const neutral = Math.tanh(bias);
    const shared = weights[start + GENERAL] ?? 0;
    const specific = weights[start + weapon] ?? 0;
    const gradient = step * (general * shared + (1 - general) * specific);
    next[start + GENERAL] = update(shared, step * general * (active - neutral));
    next[start + weapon] = update(specific, step * (1 - general) * (active - neutral));
    next[start + BIAS] = update(bias, gradient * (neutral * neutral - active * active));
    for (const [index, key] of NET.inputs.entries()) {
      next[start + index] = update(weights[start + index] ?? 0, gradient * (1 - active * active) * action[key]);
    }
  }
  return { steps: Math.min(NET.warmup, (previous?.steps ?? 0) + 1), weights: next };
}

export function networkValue(net: EchoNetwork, kind: WeaponKind, action: Tactics, general: number, baseline: number): number {
  const share = NET.share * net.steps / NET.warmup;
  const prediction = output(net.weights, GENERAL + 1 + WEAPON_KINDS.indexOf(kind), action, general);
  return baseline * (1 - share) + prediction * share;
}
