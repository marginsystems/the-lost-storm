import { LADDER } from '../sim/world/run-state.ts';
import type { DescentGear, DescentRow, DescentRun } from './descent-band.ts';
import { DESCENT_BAND, descentRow, descentTable, runDescent } from './descent-band.ts';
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
const rows: DescentRow[] = [];
for (const depth of depths) {
  const runs: DescentRun[] = [];
  for (const [index, build] of builds.entries()) {
    for (const seed of seeds) {
      const zone: string = zones[(index + seed) % zones.length] ?? '';
      const run: DescentRun = runDescent(CONTENT, POLICIES, { build, depth, zone, seed, red, gear });
      runs.push(run);
      process.stderr.write(`${JSON.stringify(run)}\n`);
    }
  }
  rows.push(descentRow(depth, runs, LADDER.limit));
}
process.stdout.write(`${descentTable(rows)}\n`);
