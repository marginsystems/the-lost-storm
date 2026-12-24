import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Fields } from '../sim/content/read.ts';
import { fields } from '../sim/content/read.ts';

const GUIDE: string = 'REMIX.md';
const MADE_BY_THE_EXAMPLE: ReadonlySet<string> = new Set<string>(['tools/build-cat.ts', 'public/audio/']);
const FENCE: RegExp = /```[a-z]*\n[\s\S]*?```/g;
const SCRIPT: RegExp = /```ts\n([\s\S]*?)```/;
const QUOTED: RegExp = /`([^`\n]+)`/g;
const LINKED: RegExp = /\]\((?!https?:)([^)#]+)(?:#[^)]*)?\)/g;
const REPO_PATH: RegExp = /^(?:data|docs|licenses|play|public|sim|src|test|tools)\/[\w./-]*$/;
const SCRIPT_PATH: RegExp = /'((?:data|public\/models|src|sim)\/[\w./-]+\.\w+)'/g;
const ROW: RegExp = /^\| `([^`]+)` \| ([^|]+) \|/gm;
const CAT_ROW: RegExp = /\b([a-z][a-z_]*): '[A-Z][A-Za-z ]*'/g;
const STEP_THREE: RegExp = /^3\. Let the game play[^\n]*/m;
const KEYS: readonly string[] = ['id', 'stat'];

const guide: string = readFileSync(GUIDE, 'utf8');
const prose: string = guide.replace(FENCE, '');
const script: string = SCRIPT.exec(guide)?.[1] ?? '';

function captures(text: string, pattern: RegExp): readonly string[] {
  return [...text.matchAll(pattern)].map((match: RegExpMatchArray): string => match[1] ?? '');
}

function step(value: unknown, name: string): unknown {
  if (!Array.isArray(value)) return typeof value === 'object' && value !== null ? fields(value, name)[name] : undefined;
  return value.find((row: unknown): boolean => {
    const source: Fields = fields(row, name);
    return KEYS.some((key: string): boolean => source[key] === name);
  });
}

function holds(path: string, value: string): boolean {
  const text: string = readFileSync(path, 'utf8');
  const names: readonly string[] = value.split('.');
  if (path.endsWith('.json')) return names.reduce(step, JSON.parse(text)) !== undefined;
  const [constant = '', field = ''] = names;
  const body: string | undefined = text.split(`export const ${constant} = {`)[1]?.split('} as const')[0];
  return body?.includes(`\n  ${field}: `) ?? false;
}

void test('every file the remix guide names exists, apart from the ones its example makes', (): void => {
  const named: readonly string[] = [...captures(prose, QUOTED).filter((text: string): boolean => REPO_PATH.test(text)), ...captures(prose, LINKED), ...captures(script, SCRIPT_PATH)];
  assert.ok(named.length > 40, 'the guide names its files as `path` or as a link');
  assert.deepEqual(named.filter((path: string): boolean => !existsSync(path) && !MADE_BY_THE_EXAMPLE.has(path)), [], `${GUIDE} names files that are gone; correct the guide in the same change`);
});

void test('every value in the remix guide is still where its table says', (): void => {
  const rows: readonly RegExpMatchArray[] = [...guide.matchAll(ROW)];
  assert.ok(rows.length > 10, 'the table lists a file and its values');
  const gone: readonly string[] = rows.flatMap(([, path = '', values = '']: RegExpMatchArray): string[] => captures(values, QUOTED).filter((value: string): boolean => !holds(path, value)).map((value: string): string => `${path}: ${value}`));
  assert.deepEqual(gone, [], `${GUIDE} names values that have moved; correct the guide in the same change`);
});

void test('the guide sees a value that is not there', (): void => {
  assert.ok(holds('data/monsters.json', 'unfinished_taker.life'));
  assert.ok(!holds('data/monsters.json', 'unfinished_taker.lives'));
  assert.ok(!holds('data/monsters.json', 'nobody.life'));
  assert.ok(holds('src/render/iso-camera.ts', 'CAMERA.distance'));
  assert.ok(!holds('src/render/iso-camera.ts', 'CAMERA.nothing'));
  assert.ok(!holds('src/render/shot-bodies.ts', 'SHOT_BODIES.fore'));
});

void test('the example of the remix guide still fits the game', (): void => {
  const cats: readonly string[] = captures(script.split('const CATS')[1]?.split('};')[0] ?? '', CAT_ROW);
  assert.ok(cats.length > 30, 'the example lists the monsters it changes');
  assert.deepEqual(cats.filter((id: string): boolean => !holds('data/monsters.json', id)), [], 'the example renames monsters that are gone');
  assert.ok(holds('data/rigs.json', 'wolf.clips.actions.pounce'));
  assert.ok(existsSync('public/models/animations/wolf/Gallop_Jump.glb'));
  const line: string | undefined = readFileSync('src/main.ts', 'utf8').split('\n').find((text: string): boolean => text.trim().startsWith('const sound: GameAudio'));
  const [before, after]: readonly string[] = captures(STEP_THREE.exec(prose)?.[0] ?? '', QUOTED).slice(-2);
  assert.ok(before !== undefined && after !== undefined, 'step 3 of the example names what to replace, and with what');
  assert.ok([before, after].some((base: string): boolean => line?.includes(`audibleAssetBase(${base}, `) === true), 'step 3 of the example changes this line');
  assert.ok(readFileSync('ASSETS.md', 'utf8').includes('| `public/models/creatures/rat.glb`'), 'the example adds its credit above this row');
});

void test('the build the remix guide sends people to is still there', (): void => {
  const scripts: Fields = fields(fields(JSON.parse(readFileSync('package.json', 'utf8')), 'package')['scripts'], 'scripts');
  for (const name of new Set<string>(captures(prose, /`npm run ([\w:]+)`/g))) assert.ok(scripts[name] !== undefined, `package.json has no script ${name}`);
  assert.ok(readFileSync('README.md', 'utf8').includes(`(${GUIDE})`));
});
