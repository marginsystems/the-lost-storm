import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { search } from './evolve.ts';
import type { Report, Settings } from './evolve.ts';

function integer(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value: number = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Expected integer in ' + min + '..' + max);
  return value;
}

function summary(report: Report): string {
  const { settings, history, validation } = report;
  const rows: string[] = [
    '# Balance Lab search', '',
    'Level ' + settings.level + ' · ' + history.length + ' builds · ' + settings.rounds + ' rounds · seed ' + settings.seed, '',
    'Flags require a score more than 30% above or below the initial cohort median on all three fresh seeds. These are leads for review under three fixed combat policies.', '',
    '| Build | Result | Median ratio | Weapon | Skills | Legendary gear | Parent · score change | Mutations |',
    '|---|---|---:|---|---|---|---|---|',
  ];
  for (const row of validation) {
    const entry = must(history[row.id], 'candidate');
    const { build, gear } = entry.candidate;
    const powers = Object.values(gear).flatMap((item): string[] => item?.rarity === 'stormtouched' ? [item.base] : []);
    rows.push('| ' + [row.id, row.label, row.ratio.toFixed(2), gear.weapon?.base, build.skills.join(', '), powers.join(', '), row.parentDelta === null ? 'founder' : String(entry.parent) + ' · ' + row.parentDelta.toFixed(3), row.changes.join(', ')].join(' | ') + ' |');
  }
  rows.push('', '## One-skill comparisons', '', 'The highest and lowest validated builds keep the same equipment, passives and seeds. Positive values favor the replacement. The change is measured in raw score points.', '');
  if (report.swaps.length === 0) rows.push('Neither extreme had a spare unlocked skill.');
  else {
    rows.push('| Build | Removed | Added | Median change |', '|---|---|---|---:|');
    for (const swap of report.swaps) rows.push('| ' + [swap.id, swap.removed, swap.added, swap.medianDelta.toFixed(3)].join(' | ') + ' |');
  }
  rows.push('', 'Reproduce at this revision with `node tools/balance/search.ts ' + [settings.seed, settings.level, settings.rounds, settings.width].join(' ') + '`.', '', 'In search.json, history[build ID] contains the route, gear rolls, parent and training fights. Validation contains the independent fights and ratios.', '');
  return rows.join('\n');
}

const content = loadContent();
const settings: Settings = {
  seed: integer(process.argv[2], 31415, 1, 2147483647),
  level: integer(process.argv[3], 20, 10, content.player.xp.maxLevel),
  rounds: integer(process.argv[4], 4, 1, 100),
  width: integer(process.argv[5], 12, 4, 128),
};
const dir: string = process.argv[6] ?? 'simulate-out/search';
const report: Report = search(content, settings);
const markdown: string = summary(report);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'search.json'), JSON.stringify(report, null, 2));
writeFileSync(join(dir, 'summary.md'), markdown);
process.stdout.write(markdown);
