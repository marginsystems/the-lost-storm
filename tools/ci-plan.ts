import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFFECTED, changedFiles, filesToRun, readRepository, secondsOf, selectTests } from './affected.ts';
import type { ImportGraph, Selection } from './affected.ts';
import { currentFingerprint } from './guide/fingerprint.ts';

export type Suite = 'affected' | 'queue' | 'full' | 'isolated';

export type BalanceReach = 'none' | 'data' | 'code';

export interface CiPlan {
  readonly here: boolean;
  readonly parts: readonly number[];
  readonly frames: boolean;
  readonly balance: boolean;
}

export const BALANCE_SEARCH: string = 'tools/balance/search.ts';

const PLAN = {
  secondsPerJob: 600,
  testSuffix: '.test.ts',
  dataFolder: 'data/',
  baseParts: ['package.json', 'sim', 'data', 'tools'],
  fingerprint: "import { currentFingerprint } from './tools/guide/fingerprint.ts'; process.stdout.write(currentFingerprint());",
} as const;

const FRAME_ROOTS: readonly string[] = ['tools/tree-ci.ts', 'tools/tree-bench.ts', 'tools/tree-bench.html', 'src/hud/hud-styles.ts', 'src/hud/tree-panel.ts', 'src/tokens.css'];

const FRAME_FOLDERS: readonly string[] = ['src/', 'tools/', 'sim/tree-'];

const FRAME_DATA: ReadonlySet<string> = new Set<string>(['data/skill-tree.json', 'data/chart.json']);

const SUITES: readonly Suite[] = ['affected', 'queue', 'full', 'isolated'];

const EVERY_PART: readonly number[] = [1, 2, 3, 4];

const FIXED: Readonly<Record<Exclude<Suite, 'affected'>, CiPlan>> = {
  queue: { here: false, parts: [], frames: true, balance: false },
  full: { here: false, parts: EVERY_PART, frames: true, balance: false },
  isolated: { here: false, parts: EVERY_PART, frames: true, balance: true },
};

export function readSuite(value: string | undefined): Suite {
  const suite: Suite | undefined = SUITES.find((known: Suite): boolean => known === value);
  if (suite === undefined) throw new Error(`the suite is ${value ?? 'missing'}, not affected, queue, full or isolated`);
  return suite;
}

export function loadedBy(graph: ImportGraph, roots: readonly string[]): ReadonlySet<string> {
  const imports: Map<string, string[]> = new Map<string, string[]>();
  for (const [target, importers] of graph.importers) {
    for (const importer of importers) imports.set(importer, [...(imports.get(importer) ?? []), target]);
  }
  const seen: Set<string> = new Set<string>(roots);
  for (const path of seen) for (const target of imports.get(path) ?? []) seen.add(target);
  return seen;
}

export function partsFor(seconds: number): readonly number[] {
  const count: number = Math.min(EVERY_PART.length, Math.ceil(seconds / PLAN.secondsPerJob));
  return count <= 1 ? [] : EVERY_PART.slice(0, count);
}

export function movesFrames(changed: readonly string[], graph: ImportGraph): boolean {
  const loaded: ReadonlySet<string> = loadedBy(graph, FRAME_ROOTS);
  const drawn = (path: string): boolean => loaded.has(path) && !path.endsWith(PLAN.testSuffix) && FRAME_FOLDERS.some((folder: string): boolean => path.startsWith(folder));
  return changed.some((path: string): boolean => FRAME_DATA.has(path) || drawn(path));
}

export function balanceReach(changed: readonly string[], loaded: ReadonlySet<string>): BalanceReach {
  const reached: readonly string[] = changed.filter((path: string): boolean => loaded.has(path) && !path.endsWith(PLAN.testSuffix));
  if (reached.length === 0) return 'none';
  return reached.every((path: string): boolean => path.startsWith(PLAN.dataFolder)) ? 'data' : 'code';
}

export function planOf(suite: Suite, selection: Selection, changed: readonly string[] | null, graph: ImportGraph, testFiles: readonly string[], fingerprintMoved: () => boolean): CiPlan {
  if (suite !== 'affected') return FIXED[suite];
  const parts: readonly number[] = partsFor(secondsOf(filesToRun(selection, testFiles)));
  const reach: BalanceReach = changed === null ? 'code' : balanceReach(changed, loadedBy(graph, [BALANCE_SEARCH]));
  return {
    here: parts.length === 0,
    parts,
    frames: changed === null || selection.kind === 'everything' || movesFrames(changed, graph),
    balance: reach === 'code' || (reach === 'data' && fingerprintMoved()),
  };
}

export function outputsOf(plan: CiPlan): string {
  return [`here=${plan.here}`, `parts=${JSON.stringify(plan.parts)}`, `frames=${plan.frames}`, `balance=${plan.balance}`].join('\n');
}

function succeed(result: SpawnSyncReturns<string>, what: string): string {
  if (result.status !== 0) throw new Error(`${what} failed: ${result.stderr}`);
  return result.stdout;
}

function fingerprintAt(root: string, base: string): string {
  const folder: string = mkdtempSync(join(tmpdir(), 'ci-plan-'));
  const archive: string = join(folder, 'base.tar');
  const tree: string = join(folder, 'tree');
  mkdirSync(tree);
  succeed(spawnSync('git', ['archive', '--format=tar', `--output=${archive}`, base, ...PLAN.baseParts], { cwd: root, encoding: 'utf8' }), 'git archive');
  succeed(spawnSync('tar', ['-xf', archive, '-C', tree], { encoding: 'utf8' }), 'tar');
  return succeed(spawnSync(process.execPath, ['--input-type=module', '--eval', PLAN.fingerprint], { cwd: tree, encoding: 'utf8' }), 'the base fingerprint');
}

function main(): void {
  const root: string = process.cwd();
  const suite: Suite = readSuite(process.argv[2]);
  const base: string = process.argv[3] ?? 'origin/main';
  const { graph, testFiles } = readRepository(root, AFFECTED);
  const changed: readonly string[] | null = suite === 'affected' ? changedFiles(root, base, 'HEAD') : [];
  const selection: Selection = changed === null ? { kind: 'everything', reason: `git could not diff ${base}` } : selectTests(changed, graph, testFiles, AFFECTED);
  const plan: CiPlan = planOf(suite, selection, changed, graph, testFiles, (): boolean => fingerprintAt(root, base) !== currentFingerprint());
  console.log(outputsOf(plan));
  console.error(`${suite}: ${filesToRun(selection, testFiles).length} of ${testFiles.length} test files, ${Math.round(secondsOf(filesToRun(selection, testFiles)))} s of tests\n${outputsOf(plan)}`);
}

if (relative(process.cwd(), process.argv[1] ?? '') === relative(process.cwd(), fileURLToPath(import.meta.url))) main();
