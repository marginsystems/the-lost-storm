import type { Content } from '../../sim/content/types.ts';
import { createRng } from '../../sim/rng.ts';
import { barChoices } from '../../sim/rl/tree-build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { must } from '../../test/support.ts';
import { founder, offspring } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import { focusKey, primaryForm } from './search-focus.ts';
import type { Focus } from './search-focus.ts';
import { fight, POLICIES } from './search-fight.ts';
import type { Fight, Policy } from './search-fight.ts';
import type { FightJob } from './search-job.ts';
import { BAND, classify, diagnose, median, ratiosOf, SCENARIOS } from './diagnostics.ts';
import type { Diagnosis } from './diagnostics.ts';

export { classify } from './diagnostics.ts';

export interface Settings {
  readonly seed: number;
  readonly level: number;
  readonly rounds: number;
  readonly width: number;
  readonly focus?: Focus;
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
  readonly scenarios: readonly Diagnosis[];
  readonly retest: Recheck;
  readonly confirmed: readonly string[];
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

type Planned = Pick<Entry, 'candidate' | 'plan'>;

interface Control {
  readonly candidate: Candidate;
  readonly plan: Plan;
  readonly fights: readonly Fight[];
}

export interface Report {
  readonly controls: readonly Control[];
  readonly founderMedians: Pick<Report, 'medians' | 'rateMedians'>;
  readonly swaps: readonly Swap[];
  readonly settings: Settings;
  readonly history: readonly Entry[];
  readonly validation: readonly Finding[];
  readonly rateMedians: readonly number[];
  readonly medians: readonly number[];
  readonly band: number;
}

interface Recheck {
  readonly fights: readonly Fight[];
  readonly ratios: readonly number[];
  readonly rateRatios: readonly number[];
  readonly scenarios: readonly Diagnosis[];
}

interface Sample {
  readonly control: boolean;
  readonly id: number;
  readonly trials: readonly Measurement[];
}

const PANEL_SEED: number = 0xba1a4ce;
const RETEST_OFFSETS = [11, 12, 13] as const;
const MUTATIONS = ['gear', 'node or skill', 'route and bar', 'gear and tree'] as const;

const VALIDATION_OFFSETS = [1, 2, 3] as const;
const SWAP_OFFSETS = [4, 5, 6, 7, 8] as const;

const TRAINING_OFFSETS: readonly number[] = [0, 9, 10];
const FIXED_OFFSETS: readonly number[] = [0];

export function playFight(content: Content, job: FightJob): Fight {
  return fight(content, job.level, job.candidate, job.seed, job.pack, job.policy, job.encounter);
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

async function replay(settings: Settings, history: readonly Planned[], count: number, offsets: readonly number[], fightAll: FightAll): Promise<readonly Sample[]> {
  const replays = await measureAll(settings.level, history.flatMap((entry: Planned): Trial[] => offsets.map((offset: number): Trial => ({ candidate: entry.candidate, seed: settings.seed + offset, plan: entry.plan }))), fightAll);
  return history.map((_: Planned, index: number): Sample => ({
    control: index >= count,
    id: index,
    trials: replays.slice(index * offsets.length, (index + 1) * offsets.length),
  }));
}

function references(controls: readonly Sample[]): Pick<Report, 'medians' | 'rateMedians'> {
  const values = (key: 'score' | 'rate'): number[] => VALIDATION_OFFSETS.map((_offset: number, index: number): number =>
    median(controls.map((row: Sample): number => must(row.trials[index], 'control')[key])));
  return { medians: values('score'), rateMedians: values('rate') };
}

function comparisons(samples: readonly Sample[], extended: readonly Fight[]): Diagnosis[][] {
  const size: number = RETEST_OFFSETS.length * 2;
  const results: Diagnosis[][] = samples.map((): Diagnosis[] => []);
  for (const scenario of SCENARIOS) {
    const extra: boolean = scenario === 'boss' || scenario === 'ranged';
    if (extra && extended.length === 0) continue;
    const slot: number = scenario === 'pack' || scenario === 'ranged' ? 1 : 0;
    const groups = samples.map((row: Sample): Fight[] => row.trials.map((trial: Measurement, seed: number): Fight =>
      must(extra ? extended[row.id * size + seed * 2 + slot] : trial.fights[slot], scenario)));
    const controls = groups.filter((_group: Fight[], index: number): boolean => must(samples[index], 'sample').control);
    for (const [id, group] of groups.entries()) must(results[id], 'diagnoses').push(diagnose(scenario, group, controls));
  }
  return results;
}

export function referencePanel(content: Content, level: number): Candidate[] {
  const rng = createRng(PANEL_SEED);
  return Array.from({ length: 8 }, (): Candidate[] => DUEL_KIT.weapons.map((weapon: string): Candidate => founder(content, rng, level, weapon))).flat();
}

export async function validate(content: Content, settings: Settings, history: readonly Entry[], fightAll: FightAll): Promise<Pick<Report, 'controls' | 'founderMedians' | 'validation' | 'medians' | 'rateMedians' | 'swaps'>> {
  const panel = referencePanel(content, settings.level);
  const training = await measureAll(settings.level, panel.map((candidate: Candidate): Trial => ({ candidate, seed: 0x90000000, plan: null })), fightAll);
  const players = [...history, ...panel.map((candidate: Candidate, index: number): Planned => ({ candidate, plan: must(training[index], 'control').plan }))];
  const measured = await replay(settings, players, history.length, VALIDATION_OFFSETS, fightAll);
  const repeated = await replay(settings, players, history.length, RETEST_OFFSETS, fightAll);
  const extended = await fightAll(players.flatMap((entry: Planned): FightJob[] => RETEST_OFFSETS.flatMap((offset: number): FightJob[] =>
    [false, true].map((pack: boolean): FightJob => ({ level: settings.level, candidate: entry.candidate, seed: settings.seed + offset, pack, policy: entry.plan[pack ? 1 : 0], encounter: pack ? 'ranged' : 'boss' })))));
  const founderMedians = references(measured.filter((row: Sample): boolean => history[row.id]?.generation === 0));
  const { medians, rateMedians } = references(measured.slice(history.length));
  if (medians.some((score: number): boolean => score <= 0)) throw new Error('No positive reference score');
  const second = references(repeated.slice(history.length));
  const initial = comparisons(measured, []);
  const later = comparisons(repeated, extended);
  const controls = players.slice(history.length).map((entry: Planned, index: number): Control => {
    const id: number = history.length + index;
    const fights = [...must(initial[id], 'control'), ...must(later[id], 'control')].flatMap((row: Diagnosis): readonly Fight[] => row.fights);
    return { candidate: entry.candidate, plan: entry.plan, fights };
  });
  const validation = measured.slice(0, history.length).map(({ id, trials }: Sample): Finding => {
    const ratios = ratiosOf(trials.map((trial: Measurement): number => trial.score), medians);
    const rateRatios = ratiosOf(trials.map((trial: Measurement): number => trial.rate), rateMedians);
    const scenarios = must(initial[id], 'initial diagnostics');
    const next = must(repeated[id], 'retest').trials;
    const retest: Recheck = {
      fights: next.flatMap((trial: Measurement): readonly Fight[] => trial.fights),
      ratios: ratiosOf(next.map((trial: Measurement): number => trial.score), second.medians),
      rateRatios: ratiosOf(next.map((trial: Measurement): number => trial.rate), second.rateMedians),
      scenarios: must(later[id], 'retest diagnostics'),
    };
    const confirmed: string[] = [];
    function confirm(name: string, first: string, repeat: string): void {
      if (first === repeat && (first === 'strong' || first === 'weak')) confirmed.push(name + ' ' + first);
    }
    if (retest.ratios.length > 0) confirm('composite', classify(ratios), classify(retest.ratios));
    if (rateRatios.length > 0 && retest.rateRatios.length > 0) confirm('rate', classify(rateRatios), classify(retest.rateRatios));
    for (const [index, original] of scenarios.entries()) {
      const repeat = must(retest.scenarios[index], 'repeated encounter');
      confirm(original.scenario + ' pace', original.pace, repeat.pace);
      confirm(original.scenario + ' survival', original.survival, repeat.survival);
    }
    const entry = must(history[id], 'entry');
    const parent = entry.parent === null ? null : must(history[entry.parent], 'parent');
    const previous = parent === null ? null : must(measured[parent.id], 'parent trials');
    const parentDelta = previous === null ? null : median(trials.map((trial: Measurement, index: number): number => trial.score - must(previous.trials[index], 'previous').score));
    const rateLabel: string = rateRatios.length === trials.length ? classify(rateRatios) : 'unavailable';
    const rate: number = median(trials.map((trial: Measurement): number => trial.rate));
    return { id, scenarios, retest, confirmed, plan: entry.plan, rate, rateRatios, rateLabel, parentDelta, changes: parent === null ? [] : changes(parent.candidate, entry.candidate), ratios, ratio: median(ratios), label: classify(ratios), score: median(trials.map((trial: Measurement): number => trial.score)), fights: trials.flatMap((trial: Measurement): readonly Fight[] => trial.fights) };
  }).toSorted((a: Finding, b: Finding): number => b.ratio - a.ratio);
  const extremes: readonly Entry[] = [validation[0], validation.at(-1)].flatMap((row: Finding | undefined): Entry[] => row === undefined ? [] : [must(history[row.id], 'extreme')]);
  const swaps: readonly Swap[] = await swapsFor(content, settings, extremes, fightAll);
  return { controls, founderMedians, validation, medians, rateMedians, swaps };
}

export async function search(content: Content, settings: Settings, fightAll: FightAll = inTurn(content)): Promise<Report> {
  const { seed, level, width, rounds, focus } = settings;
  if (focus !== undefined && focus.founders.length !== width) throw new Error('Focused search needs one founder per width slot');
  const rng = createRng(seed === PANEL_SEED ? seed + 0x80000000 : seed);
  const history: Entry[] = [];
  const drafts: Draft[] = [];
  const seen = new Set<string>();
  function add(candidate: Candidate, generation: number, parent: number | null, kind: string): boolean {
    const key: string = focus === undefined ? JSON.stringify(candidate) : focusKey(candidate);
    if (seen.has(key)) return false;
    if (focus !== undefined && primaryForm(content, level, candidate) !== focus.primary) return false;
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
    const candidate = focus === undefined ? founder(content, rng, level, weapon) : must(focus.founders[i], 'founder');
    if (!add(candidate, 0, null, 'founder') && focus !== undefined) throw new Error('Founder ' + i + ' repeats or does not use ' + focus.primary);
  }
  await play();
  function extremes(): Entry[] {
    const ranked = [...history].toSorted((a: Entry, b: Entry): number => b.score - a.score);
    const size: number = Math.max(2, Math.floor(width / 4));
    const speeds = [...history].toSorted((a: Entry, b: Entry): number => b.rate - a.rate);
    const candidates = new Set<Entry>();
    for (let i = 0; i < ranked.length && candidates.size < size * 2; i += 1) {
      for (const entry of [ranked[i], ranked.at(-1 - i), speeds[i], speeds.at(-1 - i)]) {
        if (entry !== undefined && candidates.size < size * 2) candidates.add(entry);
      }
    }
    return [...candidates];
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
