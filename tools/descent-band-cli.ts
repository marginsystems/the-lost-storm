import { LADDER } from '../sim/world/run-state.ts';
import type { DescentGear, DescentJob, DescentRow, DescentRun } from './descent-band.ts';
import { DESCENT_BAND, descentJobs, descentRow, descentTable, runDescent } from './descent-band.ts';
import type { DescentRowRun, RowStand } from './descent-row.ts';
import { DESCENT_ROW, rowStand, rowTable, runRow } from './descent-row.ts';
import { POLICIES } from './simulate-policies.ts';
import { CONTENT } from './simulate-run.ts';

function option(name: string, fallback: string): string {
  const at: number = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
}

const depths: number[] = option('depths', DESCENT_BAND.depths.join(',')).split(',').map(Number);
const builds: string[] = option('builds', DESCENT_BAND.builds.join(',')).split(',');
const zones: string[] = option('zones', DESCENT_BAND.zones.join(',')).split(',');
const seeds: number[] = option('seeds', DESCENT_BAND.seeds.join(',')).split(',').map(Number);
const red: boolean = option('banner', 'blue') === 'red';
const gear: DescentGear = option('gear', 'fresh') === 'farmed' ? 'farmed' : 'fresh';
const skill: string = option('skill', DESCENT_BAND.skill);
const vows: string[] = option('vows', '').split(',').filter((id: string): boolean => id !== '');
const row: boolean = process.argv.includes('--row');

function each<T>(depth: number, run: (job: DescentJob) => T): T[] {
  return descentJobs(depth, builds, zones, seeds, { red, gear, skill, vows }).map((job: DescentJob): T => {
    const done: T = run(job);
    process.stderr.write(`${JSON.stringify(done)}\n`);
    return done;
  });
}

if (row) {
  const stands: RowStand[] = depths.flatMap((depth: number): RowStand[] => {
    const runs: DescentRowRun[] = each(depth, (job: DescentJob): DescentRowRun => runRow(CONTENT, POLICIES, job));
    return DESCENT_ROW.stands.map((stand: number): RowStand => rowStand(depth, stand, runs));
  });
  process.stdout.write(`${rowTable(stands)}\n`);
} else {
  const rows: DescentRow[] = depths.map((depth: number): DescentRow => descentRow(depth, each(depth, (job: DescentJob): DescentRun => runDescent(CONTENT, POLICIES, job)), LADDER.limit));
  process.stdout.write(`${descentTable(rows)}\n`);
}
