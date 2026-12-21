import type { Content } from '../../sim/content/types.ts';
import { createRng } from '../../sim/rng.ts';
import { barChoices } from '../../sim/rl/tree-build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { must } from '../../test/support.ts';
import { founder, offspring } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import { fight } from './search-fight.ts';
import type { Fight } from './search-fight.ts';

export interface Settings {
  readonly seed: number;
  readonly level: number;
  readonly rounds: number;
  readonly width: number;
}

interface Measurement {
  readonly fights: readonly Fight[];
  readonly score: number;
}

interface Entry extends Measurement {
  readonly id: number;
  readonly generation: number;
  readonly parent: number | null;
  readonly kind: string;
  readonly candidate: Candidate;
}

interface Finding extends Measurement {
  readonly id: number;
  readonly ratio: number;
  readonly label: string;
  readonly ratios: readonly number[];
  readonly parentDelta: number | null;
  readonly changes: readonly string[];
}

interface Swap {
  readonly id: number;
  readonly removed: string;
  readonly added: string;
  readonly deltas: readonly number[];
  readonly medianDelta: number;
}

export interface Report {
  readonly swaps: readonly Swap[];
  readonly settings: Settings;
  readonly history: readonly Entry[];
  readonly validation: readonly Finding[];
  readonly medians: readonly number[];
  readonly band: number;
}

const BAND: number = 0.3;
const MUTATIONS = ['gear', 'node or skill', 'route and bar', 'gear and tree'] as const;

function measure(content: Content, level: number, candidate: Candidate, seed: number): Measurement {
  const fights: Fight[] = [];
  let score: number = 0;
  for (const pack of [false, true]) {
    const bar = fight(content, level, candidate, seed, pack, 'rotation');
    const primary = fight(content, level, candidate, seed, pack, 'primary');
    const kite = fight(content, level, candidate, seed, pack, 'kite');
    fights.push(bar, primary, kite);
    score += Math.max(bar.score, primary.score, kite.score) / 2;
  }
  return { fights, score };
}

function median(scores: readonly number[]): number {
  const sorted: number[] = [...scores].toSorted((a: number, b: number): number => a - b);
  const high: number = Math.floor(sorted.length / 2);
  return (must(sorted[high], 'median') + must(sorted[Math.floor((sorted.length - 1) / 2)], 'median')) / 2;
}

export function classify(ratios: readonly number[]): string {
  if (ratios.length === 0 || !ratios.every(Number.isFinite)) throw new Error('Invalid validation sample');
  if (ratios.every((ratio: number): boolean => ratio > 1 + BAND)) return 'strong';
  if (ratios.every((ratio: number): boolean => ratio < 1 - BAND)) return 'weak';
  return 'unconfirmed';
}

function changes(before: Candidate, after: Candidate): string[] {
  const result: string[] = [];
  for (const [left, right] of [[before.build.route, after.build.route], [before.build.skills, after.build.skills]] as const) {
    for (const id of left) if (!right.includes(id)) result.push('-' + id);
    for (const id of right) if (!left.includes(id)) result.push('+' + id);
    if (left.join() !== right.join() && left.every((id: string): boolean => right.includes(id)) && left.length === right.length) result.push('order changed');
  }
  for (const item of Object.values(after.gear)) {
    if (item === null) continue;
    const previous = Object.values(before.gear).find((old): boolean => old?.uid === item.uid);
    if (previous === undefined || previous === null || JSON.stringify(previous) === JSON.stringify(item)) continue;
    result.push(previous.base === item.base ? 'rerolled ' + item.base : previous.base + ' → ' + item.base);
  }
  return result;
}

function swapsFor(content: Content, settings: Settings, entry: Entry, reference: readonly Measurement[]): Swap[] {
  const { build, gear } = entry.candidate;
  const spare = barChoices(content, build.route, settings.level).filter((id: string): boolean => !build.skills.includes(id));
  const swaps: Swap[] = [];
  for (const added of spare) {
    for (const removed of build.skills) {
      const skills = build.skills.map((id: string): string => id === removed ? added : id);
      const variant: Candidate = { gear, build: { ...build, skills } };
      const deltas = reference.map((base: Measurement, index: number): number =>
        measure(content, settings.level, variant, settings.seed + index + 1).score - base.score);
      swaps.push({ id: entry.id, removed, added, deltas, medianDelta: median(deltas) });
    }
  }
  return swaps;
}

function validate(content: Content, settings: Settings, history: readonly Entry[], finalists: readonly Entry[]): Pick<Report, 'validation' | 'medians' | 'swaps'> {
  const controls = history.filter((entry: Entry): boolean => entry.generation === 0);
  const entries = [...new Set([...controls, ...finalists])];
  const parents = finalists.flatMap((entry: Entry): Entry[] => entry.parent === null ? [] : [must(history[entry.parent], 'parent')]);
  const measured = [...new Set([...entries, ...parents])].map((entry: Entry) => ({
    id: entry.id,
    trials: [1, 2, 3].map((offset: number): Measurement => measure(content, settings.level, entry.candidate, settings.seed + offset)),
  }));
  const medians = [0, 1, 2].map((index: number): number => median(measured.slice(0, controls.length).map((row): number => must(row.trials[index], 'control').score)));
  if (medians.some((score: number): boolean => score <= 0)) throw new Error('No positive reference score');
  const validation = measured.slice(0, entries.length).map(({ id, trials }): Finding => {
    const ratios = trials.map((trial: Measurement, index: number): number => trial.score / must(medians[index], 'reference'));
    const entry = must(history[id], 'entry');
    const parent = entry.parent === null ? null : must(history[entry.parent], 'parent');
    const previous = parent === null ? null : must(measured.find((row): boolean => row.id === parent.id), 'parent trials');
    const parentDelta = previous === null ? null : median(trials.map((trial: Measurement, index: number): number => trial.score - must(previous.trials[index], 'previous').score));
    return { id, parentDelta, changes: parent === null ? [] : changes(parent.candidate, entry.candidate), ratios, ratio: median(ratios), label: classify(ratios), score: median(trials.map((trial: Measurement): number => trial.score)), fights: trials.flatMap((trial: Measurement): readonly Fight[] => trial.fights) };
  }).toSorted((a: Finding, b: Finding): number => b.ratio - a.ratio);
  const swaps: Swap[] = [];
  for (const row of [validation[0], validation.at(-1)]) {
    if (row === undefined) continue;
    const entry = must(history[row.id], 'extreme');
    const reference = must(measured.find((trial): boolean => trial.id === row.id), 'reference fights');
    swaps.push(...swapsFor(content, settings, entry, reference.trials));
  }
  return { validation, medians, swaps };
}

export function search(content: Content, settings: Settings): Report {
  const { seed, level, width, rounds } = settings;
  const rng = createRng(seed);
  const history: Entry[] = [];
  const seen = new Set<string>();
  function add(candidate: Candidate, generation: number, parent: number | null, kind: string): boolean {
    const key: string = JSON.stringify(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    history.push({ id: history.length, generation, parent, kind, candidate, ...measure(content, level, candidate, seed) });
    return true;
  }
  for (let i = 0; i < width; i += 1) {
    const weapon: string = must(DUEL_KIT.weapons[i % DUEL_KIT.weapons.length], 'weapon');
    add(founder(content, rng, level, weapon), 0, null, 'founder');
  }
  function extremes(): Entry[] {
    const ranked = [...history].toSorted((a: Entry, b: Entry): number => b.score - a.score);
    const size: number = Math.max(2, Math.floor(width / 4));
    return [...ranked.slice(0, size), ...ranked.slice(-size).toReversed()];
  }
  for (let generation = 1; generation <= rounds; generation += 1) {
    const parents = extremes();
    for (let i = 0; i < width; i += 1) {
      const parent = must(parents[i % parents.length], 'parent');
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const kind: number = (generation + i + attempt) % MUTATIONS.length;
        const child = offspring(content, rng, level, parent.candidate, kind);
        if (add(child, generation, parent.id, must(MUTATIONS[kind], 'mutation'))) break;
      }
    }
  }
  return { settings, history, band: BAND, ...validate(content, settings, history, extremes()) };
}
