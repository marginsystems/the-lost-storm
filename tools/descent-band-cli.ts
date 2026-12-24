import { LADDER } from '../sim/world/run-state.ts';
import type { DescentGear, DescentJob, DescentRow, DescentRun } from './descent-band.ts';
import { DESCENT_BAND, descentJobs, descentRow, descentTable, runDescent } from './descent-band.ts';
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
const rows: DescentRow[] = [];
for (const depth of depths) {
  const runs: DescentRun[] = descentJobs(depth, builds, zones, seeds, { red, gear, skill, vows }).map((job: DescentJob): DescentRun => {
    const run: DescentRun = runDescent(CONTENT, POLICIES, job);
    process.stderr.write(`${JSON.stringify(run)}\n`);
    return run;
  });
  rows.push(descentRow(depth, runs, LADDER.limit));
}
process.stdout.write(`${descentTable(rows)}\n`);
