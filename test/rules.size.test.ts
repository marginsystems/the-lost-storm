import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOTS: readonly string[] = ['src', 'sim'];
const MAX_FUNCTION_LINES: number = 400;
const DECLARED: RegExp = /^(?:export )?(?:default )?(?:async )?function\*? (\w+)/;
const ARROW: RegExp = /^(?:export )?const (\w+)\b.*=> \{$/;
const CLOSES: RegExp = /^\}[;)]*$/;

const STILL_LONG: readonly string[] = [
  'src/audio/system.ts:createAudioSystem',
  'src/backend/remote.ts:createRemoteBackend',
  'src/hideout/chat-view.ts:createChatView',
  'src/hud/auction-panel.ts:createAuctionPanel',
  'src/hud/map-panel.ts:createMapPanel',
  'src/hud/run-table-panel.ts:createRunTablePanel',
  'src/hud/tree-panel.ts:createTreePanel',
  'src/input.ts:createInput',
  'src/mobile/touch-ui.ts:createTouchControls',
  'src/render/actor-view.ts:createActorView',
  'src/render/actors.ts:createActors',
  'src/render/character-loader.ts:instantiateRig',
  'src/render/effects.ts:createEffects',
  'src/render/moment-view.ts:createMomentView',
  'src/render/other-fx.ts:createOtherFx',
  'src/render/others.ts:createOthers',
  'src/render/overlays.ts:createOverlays',
  'src/render/storm-effects.ts:createStormEffects',
  'src/render/zone-view.ts:buildZoneView',
];

interface LongFunction {
  readonly name: string;
  readonly lines: number;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string): string[] => {
    const path: string = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

function longFunctions(path: string, text: string): LongFunction[] {
  const lines: readonly string[] = text.split('\n');
  return lines.flatMap((line: string, from: number): LongFunction[] => {
    const name: string | undefined = (DECLARED.exec(line) ?? ARROW.exec(line))?.[1];
    if (name === undefined || line.endsWith('}')) return [];
    const body: number = lines.slice(from + 1).findIndex((next: string): boolean => CLOSES.test(next));
    const length: number = body < 0 ? lines.length - from : body + 2;
    return length > MAX_FUNCTION_LINES ? [{ name: `${path}:${name}`, lines: length }] : [];
  });
}

function problems(found: readonly LongFunction[], listed: readonly string[]): string[] {
  const names: ReadonlySet<string> = new Set<string>(found.map((entry: LongFunction): string => entry.name));
  return [
    ...found.filter((entry: LongFunction): boolean => !listed.includes(entry.name)).map((entry: LongFunction): string => `${entry.name} has ${entry.lines} lines, the limit is ${MAX_FUNCTION_LINES}: move a part of it into its own file`),
    ...listed.filter((name: string): boolean => !names.has(name)).map((name: string): string => `${name} is within the limit now: take it off STILL_LONG`),
  ];
}

function sample(name: string, length: number): string {
  return [`export function ${name}(): void {`, ...Array.from({ length: length - 2 }, (): string => '  step();'), '}'].join('\n');
}

void test('a function may not grow past the limit, and the list of older ones only gets shorter', (): void => {
  assert.deepEqual(problems(ROOTS.flatMap(sourceFiles).flatMap((path: string): LongFunction[] => longFunctions(path, readFileSync(path, 'utf8'))), STILL_LONG), []);
});

void test('a function over the limit is found unless it is listed', (): void => {
  const text: string = `${sample('fits', MAX_FUNCTION_LINES)}\n\n${sample('grew', MAX_FUNCTION_LINES + 1)}`;
  const found: readonly LongFunction[] = longFunctions('src/a.ts', text);
  assert.deepEqual(found, [{ name: 'src/a.ts:grew', lines: MAX_FUNCTION_LINES + 1 }]);
  assert.equal(problems(found, []).length, 1);
  assert.deepEqual(problems(found, ['src/a.ts:grew']), []);
});

void test('a listed function that is short again or gone has to leave the list', (): void => {
  assert.equal(problems(longFunctions('src/a.ts', sample('fits', MAX_FUNCTION_LINES)), ['src/a.ts:fits']).length, 1);
  assert.equal(problems([], ['src/a.ts:gone']).length, 1);
});

void test('an arrow function at the top level is measured like any other', (): void => {
  const text: string = sample('build', MAX_FUNCTION_LINES + 1).replace('export function build(): void {', 'export const build = (): void => {').replace(/\}$/, '};');
  assert.deepEqual(longFunctions('src/a.ts', text), [{ name: 'src/a.ts:build', lines: MAX_FUNCTION_LINES + 1 }]);
});

void test('a function on one line is not measured up to the end of the next one', (): void => {
  const text: string = ['function nothing(): void {}', ...Array.from({ length: MAX_FUNCTION_LINES }, (): string => ''), sample('fits', MAX_FUNCTION_LINES)].join('\n');
  assert.deepEqual(longFunctions('src/a.ts', text), []);
});
