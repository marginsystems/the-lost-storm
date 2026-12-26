import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { median, reportRows, SCENARIOS } from './diagnostics.ts';
import { search } from './evolve.ts';
import { readFocus } from './search-focus.ts';
import type { Fight } from './search-fight.ts';
import type { Report, Settings } from './evolve.ts';
import { openPool } from './search-pool.ts';
import type { FightPool } from './search-pool.ts';

function integer(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value: number = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Expected integer in ' + min + '..' + max);
  return value;
}

const totals = (labels: readonly string[]): string => ['strong', 'weak', 'unconfirmed', 'unavailable'].map((label: string): string => String(labels.filter((value: string): boolean => value === label).length) + ' ' + label).join(', ');

function shellPath(path: string): string {
  return "'" + path.replaceAll("'", "'\\''") + "'";
}

function summary(report: Report, output: string): string {
  const { settings, history, validation } = report;
  const repeated = validation.filter((row): boolean => row.confirmed.length > 0);
  const families = (label: string): string => {
    const counts = new Map<number, number>();
    for (const row of validation) {
      if (!row.confirmed.some((alert: string): boolean => alert.endsWith(' ' + label))) continue;
      const id: number = must(history[row.id], 'candidate').founderId;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts.size === 0 ? 'none' : [...counts].map(([id, count]): string => '#' + id + ' (' + count + ')').join(', ');
  };
  const confirmed = (metric: string): string => ['strong', 'weak'].map((label: string): string => String(validation.filter((row): boolean => row.confirmed.includes(metric + ' ' + label)).length) + ' ' + label).join(', ');
  const rows: string[] = [
    '# Balance Lab search', '',
    'Level ' + settings.level + ' · ' + history.length + ' builds · ' + settings.rounds + ' rounds · seed ' + settings.seed, '',
    'Six-seed composite · ' + confirmed('composite'), '',
    'Six-seed clear rate · ' + confirmed('rate'), '',
    'Initial composite score · ' + totals(validation.map((row): string => row.label)), '',
    'Initial clear rate · ' + totals(validation.map((row): string => row.rateLabel)), '',
    'Repeated alerts · ' + repeated.length + ' builds · ' + new Set(repeated.map((row): number => must(history[row.id], 'candidate').founderId)).size + ' starting families', '',
    'Strong families · ' + families('strong'), '',
    'Weak families · ' + families('weak'), '',
    'The reference panel has ' + report.controls.length + ' independent builds split evenly across weapon groups. On the first three seeds their typical score is ' + median(report.medians).toFixed(3) + ' (median of medians), compared to ' + median(report.founderMedians.medians).toFixed(3) + ' for the search founders.', '',
    'A flag requires all three seeds to differ from their reference medians by over 30% for pace or score, or 30 percentage points of life for survival. Repeated alerts persist across two independent sets. A build can be fast in one encounter and slow in another.', '',
    '## Encounter checks', '',
    'The retest adds a 60-second phased boss with starter flasks and evasion, and three separated pairs of ranged enemies for 20 seconds. Both are level-scaled stress tests. The First to Stop appears at level 36 in the campaign. Incoming damage is the median fraction of maximum life lost before healing, summed per fight. Extended results do not determine the core ranking.', '',
    '| Encounter | Pace | Survival | Clears | Deaths | Timeouts | Median progress | Incoming damage | Untouched |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|',
  ];
  for (const scenario of SCENARIOS) {
    const group = validation.map((row) => must(row.retest.scenarios.find((result): boolean => result.scenario === scenario), scenario));
    const fights = group.flatMap((result): readonly Fight[] => result.fights);
    const percent = (read: (fight: Fight) => number): string => (100 * median(fights.map(read))).toFixed(1) + '%';
    rows.push('| ' + [
      scenario, totals(group.map((result): string => result.pace)), totals(group.map((result): string => result.survival)),
      fights.filter((fight: Fight): boolean => fight.clear).length,
      fights.filter((fight: Fight): boolean => fight.remainingLife === 0).length,
      fights.filter((fight: Fight): boolean => !fight.clear && fight.remainingLife > 0).length,
      percent((fight: Fight): number => fight.damage / fight.targetLife),
      percent((fight: Fight): number => fight.incoming),
      fights.filter((fight: Fight): boolean => fight.incoming === 0).length,
    ].join(' | ') + ' |');
  }
  rows.push('', '## Builds', '', 'The table keeps the top and bottom 40 builds and fills up to 100 rows with additional repeated alerts. Alerts appear first. Casts list skills actually started in the original validation fights. Full loadouts and per-seed results are in search.json.', '',
    '| Build | Founder | Result | Median ratio | Rate | Repeated alerts | Single / pack plan | Weapon | Casts | Legendary gear | Parent · score change | Mutations |',
    '|---|---|---|---:|---|---|---|---|---|---|---|---|',
  );
  for (const row of reportRows(validation)) {
    const entry = must(history[row.id], 'candidate');
    const { gear } = entry.candidate;
    const powers = Object.values(gear).flatMap((item): string[] => item?.rarity === 'stormtouched' ? [item.base] : []);
    rows.push('| ' + [row.id, entry.founderId, row.label, row.ratio.toFixed(2), row.rateRatios.length === 0 ? 'unavailable' : median(row.rateRatios).toFixed(2) + ' ' + row.rateLabel, row.confirmed.join(', '), row.plan.join(' / '), gear.weapon?.base, [...new Set(row.fights.flatMap((fight): readonly string[] => fight.casts))].join(', '), powers.join(', '), row.parentDelta === null ? 'founder' : String(entry.parent) + ' · ' + row.parentDelta.toFixed(3), row.changes.join(', ')].join(' | ') + ' |');
  }
  rows.push('', '## One-skill comparisons', '', 'The highest and lowest validated builds keep the same equipment and passives. Both sides use the active rotation on five new paired seeds. Positive values favor the replacement. The change is measured in raw score points.', '');
  if (report.swaps.length === 0) rows.push('Neither extreme had a spare unlocked skill.');
  else {
    rows.push('| Build | Removed | Added | Median change |', '|---|---|---|---:|');
    for (const swap of report.swaps) rows.push('| ' + [swap.id, swap.removed, swap.added, swap.medianDelta.toFixed(3)].join(' | ') + ' |');
  }
  const replay: string = settings.focus === undefined ? '' : ' ' + shellPath(join(output, 'replay')) + ' ' + shellPath(join(output, 'focus.json'));
  if (settings.focus !== undefined) rows.push('', 'Primary form held at ' + settings.focus.primary + '. Use the saved focus.json to repeat this search.');
  rows.push('', 'Reproduce at this revision with `node tools/balance/search.ts ' + [settings.seed, settings.level, settings.rounds, settings.width].join(' ') + replay + '`.', '', 'In search.json, history[build ID] contains the route, gear rolls, parent and training fights. Validation contains the independent fights and ratios.', '');
  return rows.join('\n');
}

const content = loadContent();
const level: number = integer(process.argv[3], 20, 10, content.player.xp.maxLevel);
const input: string | undefined = process.argv[7];
const settings: Settings = {
  seed: integer(process.argv[2], 31415, 1, 2147483647),
  level,
  ...(input === undefined ? {} : { focus: readFocus(content, level, JSON.parse(readFileSync(input, 'utf8'))) }),
  rounds: integer(process.argv[4], 4, 1, 100),
  width: integer(process.argv[5], 12, 4, 128),
};
const dir: string = process.argv[6] ?? 'simulate-out/search';
const pool: FightPool = openPool(availableParallelism());
const report: Report = await search(content, settings, pool.fightAll).finally(pool.close);
const markdown: string = summary(report, dir);
mkdirSync(dir, { recursive: true });
if (settings.focus !== undefined) writeFileSync(join(dir, 'focus.json'), JSON.stringify(settings.focus, null, 2));
writeFileSync(join(dir, 'search.json'), JSON.stringify(report, null, 2));
writeFileSync(join(dir, 'summary.md'), markdown);
process.stdout.write(markdown);
