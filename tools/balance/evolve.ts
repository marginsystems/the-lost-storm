import type { Content } from '../../sim/content/types.ts';
import { createRng } from '../../sim/rng.ts';
import { barChoices } from '../../sim/rl/tree-build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { must } from '../../test/support.ts';
import { founder, offspring } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import { fight, POLICIES } from './search-fight.ts';
import type { Fight, Policy } from './search-fight.ts';
import type { FightJob } from './search-job.ts';

export interface Settings {
  readonly seed: number;
  readonly level: number;
  readonly rounds: number;
  readonly width: number;
}

type Plan = readonly [Policy, Policy];

export type FightAll = (jobs: readonly FightJob[]) => Promise<readonly Fight[]>;

interface Trial {
  readonly candidate: Candidate;
  readonly seed: number;
  readonly plan: Plan | null;
}

interface Draft {
  readonly founderId: number;
  readonly id: number;
  readonly generation: number;
  readonly parent: number | null;
  readonly kind: string;
  readonly candidate: Candidate;
}

interface Measurement {
  readonly plan: Plan;
  readonly rate: number;
  readonly fights: readonly Fight[];
  readonly score: number;
}

interface Entry extends Measurement, Draft {}

interface Finding extends Measurement {
  readonly id: number;
  readonly rateRatios: readonly number[];
  readonly rateLabel: string;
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
  readonly seeds: readonly number[];
  readonly deltas: readonly number[];
  readonly medianDelta: number;
}

export interface Report {
  readonly swaps: readonly Swap[];
  readonly settings: Settings;
  readonly history: readonly Entry[];
  readonly validation: readonly Finding[];
  readonly rateMedians: readonly number[];
  readonly medians: readonly number[];
  readonly band: number;
}

const BAND: number = 0.3;
const MUTATIONS = ['gear', 'node or skill', 'route and bar', 'gear and tree'] as const;

const VALIDATION_OFFSETS = [1, 2, 3] as const;
const SWAP_OFFSETS = [4, 5, 6, 7, 8] as const;

const TRAINING_OFFSETS: readonly number[] = [0, 9, 10];
const FIXED_OFFSETS: readonly number[] = [0];

export function playFight(content: Content, job: FightJob): Fight {
  return fight(content, job.level, job.candidate, job.seed, job.pack, job.policy);
}

export function inTurn(content: Content): FightAll {
  return (jobs: readonly FightJob[]): Promise<readonly Fight[]> => Promise.resolve(jobs.map((job: FightJob): Fight => playFight(content, job)));
}

function offsetsOf(trial: Trial): readonly number[] {
  return trial.plan === null ? TRAINING_OFFSETS : FIXED_OFFSETS;
}

function jobsOf(level: number, trial: Trial): readonly FightJob[] {
  const { candidate, seed, plan } = trial;
  return [false, true].flatMap((pack: boolean): FightJob[] => {
    const policies: readonly Policy[] = plan === null ? POLICIES : [plan[pack ? 1 : 0]];
    return policies.flatMap((policy: Policy): FightJob[] => offsetsOf(trial).map((offset: number): FightJob => ({ level, candidate, seed: seed + offset, pack, policy })));
  });
}

function bestOf(fights: readonly Fight[], runs: number): Fight {
  const medians: Fight[] = [];
  for (let from = 0; from < fights.length; from += runs) {
    medians.push(must(fights.slice(from, from + runs).toSorted((a: Fight, b: Fight): number => a.score - b.score)[Math.floor(runs / 2)], 'median trial'));
  }
  return medians.reduce((best: Fight, trial: Fight): Fight => trial.score > best.score ? trial : best);
}

function measurementOf(trial: Trial, fights: readonly Fight[]): Measurement {
  const runs: number = offsetsOf(trial).length;
  const boss = bestOf(fights.slice(0, fights.length / 2), runs);
  const pack = bestOf(fights.slice(fights.length / 2), runs);
  return { fights, plan: [boss.policy, pack.policy], score: (boss.score + pack.score) / 2, rate: Math.sqrt(boss.rate * pack.rate) };
}

async function measureAll(level: number, trials: readonly Trial[], fightAll: FightAll): Promise<readonly Measurement[]> {
  const jobs: readonly (readonly FightJob[])[] = trials.map((trial: Trial): readonly FightJob[] => jobsOf(level, trial));
  const fights: readonly Fight[] = await fightAll(jobs.flat());
  let from: number = 0;
  return trials.map((trial: Trial, index: number): Measurement => {
    const until: number = from + must(jobs[index], 'jobs of a trial').length;
    const own: readonly Fight[] = fights.slice(from, until);
    from = until;
    return measurementOf(trial, own);
  });
}

function median(scores: readonly number[]): number {
  const sorted: number[] = [...scores].toSorted((a: number, b: number): number => a - b);
  const high: number = Math.floor(sorted.length / 2);
  return (must(sorted[high], 'median') + must(sorted[Math.floor((sorted.length - 1) / 2)], 'median')) / 2;
}

export function classify(ratios: readonly number[]): string {
  if (ratios.length !== 3 || !ratios.every(Number.isFinite)) throw new Error('Invalid validation sample');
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

interface Change {
  readonly removed: string;
  readonly added: string;
  readonly candidate: Candidate;
}

function variantsOf(content: Content, level: number, { build, gear }: Candidate): readonly Change[] {
  const spare = barChoices(content, build.route, level).filter((id: string): boolean => !build.skills.includes(id));
  return spare.flatMap((added: string): Change[] => build.skills.map((removed: string): Change => {
    const skills = build.skills.map((id: string): string => id === removed ? added : id);
    return { removed, added, candidate: { gear, build: { ...build, skills } } };
  }));
}

async function swapsFor(content: Content, settings: Settings, entries: readonly Entry[], fightAll: FightAll): Promise<readonly Swap[]> {
  const seeds = SWAP_OFFSETS.map((offset: number): number => settings.seed + offset);
  const bars = entries.map(({ id, candidate }: Entry) => ({ id, candidate, variants: variantsOf(content, settings.level, candidate) })).filter(({ variants }): boolean => variants.length > 0);
  const candidates: readonly Candidate[] = bars.flatMap(({ candidate, variants }): Candidate[] => [candidate, ...variants.map((variant: Change): Candidate => variant.candidate)]);
  const measured = await measureAll(settings.level, candidates.flatMap((candidate: Candidate): Trial[] => seeds.map((seed: number): Trial => ({ candidate, seed, plan: ['rotation', 'rotation'] }))), fightAll);
  const score = (candidate: number, seed: number): number => must(measured[candidate * seeds.length + seed], 'swap trial').score;
  let reference: number = 0;
  return bars.flatMap(({ id, variants }): Swap[] => {
    const own: number = reference;
    reference += 1 + variants.length;
    return variants.map(({ removed, added }: Change, index: number): Swap => {
      const deltas = seeds.map((_seed: number, at: number): number => score(own + 1 + index, at) - score(own, at));
      return { id, removed, added, seeds, deltas, medianDelta: median(deltas) };
    });
  });
}

async function validate(content: Content, settings: Settings, history: readonly Entry[], fightAll: FightAll): Promise<Pick<Report, 'validation' | 'medians' | 'rateMedians' | 'swaps'>> {
  const replays = await measureAll(settings.level, history.flatMap((entry: Entry): Trial[] => VALIDATION_OFFSETS.map((offset: number): Trial => ({ candidate: entry.candidate, seed: settings.seed + offset, plan: entry.plan }))), fightAll);
  const measured = history.map((entry: Entry, index: number) => ({
    founder: entry.generation === 0,
    id: entry.id,
    trials: replays.slice(index * VALIDATION_OFFSETS.length, (index + 1) * VALIDATION_OFFSETS.length),
  }));
  const controls = measured.filter((row): boolean => row.founder);
  const medians = [0, 1, 2].map((index: number): number => median(controls.map((row): number => must(row.trials[index], 'control').score)));
  const rateMedians = [0, 1, 2].map((index: number): number => median(controls.map((row): number => must(row.trials[index], 'control').rate)));
  if (medians.some((score: number): boolean => score <= 0)) throw new Error('No positive reference score');
  const validation = measured.map(({ id, trials }): Finding => {
    const rateRatios = trials.flatMap((trial: Measurement, index: number): number[] => {
      const reference: number = must(rateMedians[index], 'rate reference');
      return reference > 0 ? [trial.rate / reference] : [];
    });
    const ratios = trials.map((trial: Measurement, index: number): number => trial.score / must(medians[index], 'reference'));
    const entry = must(history[id], 'entry');
    const parent = entry.parent === null ? null : must(history[entry.parent], 'parent');
    const previous = parent === null ? null : must(measured[parent.id], 'parent trials');
    const parentDelta = previous === null ? null : median(trials.map((trial: Measurement, index: number): number => trial.score - must(previous.trials[index], 'previous').score));
    const rateLabel: string = rateRatios.length === trials.length ? classify(rateRatios) : 'unavailable';
    const rate: number = median(trials.map((trial: Measurement): number => trial.rate));
    return { id, plan: entry.plan, rate, rateRatios, rateLabel, parentDelta, changes: parent === null ? [] : changes(parent.candidate, entry.candidate), ratios, ratio: median(ratios), label: classify(ratios), score: median(trials.map((trial: Measurement): number => trial.score)), fights: trials.flatMap((trial: Measurement): readonly Fight[] => trial.fights) };
  }).toSorted((a: Finding, b: Finding): number => b.ratio - a.ratio);
  const extremes: readonly Entry[] = [validation[0], validation.at(-1)].flatMap((row: Finding | undefined): Entry[] => row === undefined ? [] : [must(history[row.id], 'extreme')]);
  const swaps: readonly Swap[] = await swapsFor(content, settings, extremes, fightAll);
  return { validation, medians, rateMedians, swaps };
}

export async function search(content: Content, settings: Settings, fightAll: FightAll = inTurn(content)): Promise<Report> {
  const { seed, level, width, rounds } = settings;
  const rng = createRng(seed);
  const history: Entry[] = [];
  const drafts: Draft[] = [];
  const seen = new Set<string>();
  function add(candidate: Candidate, generation: number, parent: number | null, kind: string): boolean {
    const key: string = JSON.stringify(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    const id: number = history.length + drafts.length;
    const founderId: number = parent === null ? id : must(history[parent], 'parent').founderId;
    drafts.push({ id, founderId, generation, parent, kind, candidate });
    return true;
  }
  async function play(): Promise<void> {
    const round: readonly Draft[] = drafts.splice(0);
    const measured = await measureAll(level, round.map(({ candidate }: Draft): Trial => ({ candidate, seed, plan: null })), fightAll);
    round.forEach((draft: Draft, index: number): void => {
      history.push({ ...draft, ...must(measured[index], 'measurement') });
    });
  }
  for (let i = 0; i < width; i += 1) {
    const weapon: string = must(DUEL_KIT.weapons[i % DUEL_KIT.weapons.length], 'weapon');
    add(founder(content, rng, level, weapon), 0, null, 'founder');
  }
  await play();
  function extremes(): Entry[] {
    const ranked = [...history].toSorted((a: Entry, b: Entry): number => b.score - a.score);
    const size: number = Math.max(2, Math.floor(width / 4));
    return [...ranked.slice(0, size), ...ranked.slice(-size).toReversed()];
  }
  async function breed(generation: number): Promise<void> {
    if (generation > rounds) return;
    const parents = extremes();
    for (let i = 0; i < width; i += 1) {
      const parent = must(parents[i % parents.length], 'parent');
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const kind: number = (generation + i + Math.floor(i / parents.length) + attempt) % MUTATIONS.length;
        const child = offspring(content, rng, level, parent.candidate, kind);
        if (add(child, generation, parent.id, must(MUTATIONS[kind], 'mutation'))) break;
      }
    }
    await play();
    await breed(generation + 1);
  }
  await breed(1);
  return { settings, history, band: BAND, ...await validate(content, settings, history, fightAll) };
}
