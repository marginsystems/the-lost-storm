import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STORM_COVER } from './cover/storm-cover.ts';
import { VEIL } from './veil.ts';

const css: string = readFileSync(new URL('./veil.css', import.meta.url), 'utf8');
const host: string = `.${STORM_COVER.hostClass}`;
const covered: string = `${host}.${VEIL.coverClass}`;

interface Frame {
  readonly at: number;
  readonly body: string;
}

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  assert.notEqual(block, undefined, selector);
  return (block ?? '').split('{')[1] ?? '';
}

function transitions(body: string): readonly string[] {
  return (/transition:([^;]*);/.exec(body)?.[1] ?? '').split(/,(?![^(]*\))/).map((part: string): string => part.trim().replace(/\s+/g, ' '));
}

void test('at rest under the cover the storm hides the whole picture', (): void => {
  assert.ok(ruleBody('.storm-base,\n.storm-sky,\n.storm-grain').includes('inset: 0;'));
  assert.ok(ruleBody(`${covered} .storm-base`).includes('opacity: 1;'));
  assert.ok(ruleBody('.storm-base').includes('opacity: 0;'));
});

void test('the storm leaves the render tree once its banks have parted and is back before they close', (): void => {
  assert.ok(ruleBody(host).includes('visibility: hidden;'));
  assert.deepEqual(transitions(ruleBody(host)), ['visibility 0s linear var(--spring-bouncy-ms)']);
  assert.ok(ruleBody(covered).includes('visibility: visible;'));
  assert.deepEqual(transitions(ruleBody(covered)), ['visibility 0s']);
  for (const selector of ['.storm-base', '.storm-light', '.storm-flash', '.storm-bank', '.storm-grain', '.storm-rule']) {
    for (const move of transitions(ruleBody(selector))) assert.match(move, /^(opacity|transform) var\(--spring-(bouncy|smooth|snappy)-ms\) var\(--spring-(smooth|snappy)\)( calc\(var\(--spring-bouncy-ms\) - var\(--spring-smooth-ms\)\))?$/, selector);
  }
});

void test('the world shows through the middle first: the flat colour is gone before the banks are', (): void => {
  assert.deepEqual(transitions(ruleBody('.storm-base')), ['opacity var(--spring-snappy-ms) var(--spring-snappy)']);
  assert.deepEqual(transitions(ruleBody('.storm-bank')), ['opacity var(--spring-smooth-ms) var(--spring-smooth) calc(var(--spring-bouncy-ms) - var(--spring-smooth-ms))', 'transform var(--spring-bouncy-ms) var(--spring-smooth)']);
});

void test('everything that moves in the storm moves off the main thread, which is busy behind it', (): void => {
  const storm: string = css.slice(css.indexOf(`${host} {`));
  for (const [, list] of storm.matchAll(/transition:([^;]*);/g)) {
    for (const part of (list ?? '').split(/,(?![^(]*\))/)) assert.match(part.trim(), /^(opacity|transform|visibility) /);
  }
  const frames: string = storm.slice(storm.indexOf('@keyframes'), storm.indexOf('@media'));
  for (const [, property] of frames.matchAll(/^\s+([a-z-]+):/gm)) assert.ok(property === 'opacity' || property === 'transform', property);
  assert.doesNotMatch(storm, /\bfilter:|backdrop-filter|mix-blend-mode|mask/);
});

void test('the light burns between the banks in the shipped file too: no rule sets translate beside transform, which the minifier drops', (): void => {
  for (const block of css.split('}')) {
    const body: string = block.split('{').at(-1) ?? '';
    assert.ok(!(/(^|\s)(translate|scale|rotate):/.test(body) && /(^|\s)transform:/.test(body)), block.trim());
  }
  const light: string = ruleBody('.storm-light');
  assert.ok(light.includes('width: max(74vw, 78vh);') && light.includes('left: calc(50% - max(37vw, 39vh));'));
  assert.ok(light.includes('height: 150%;') && light.includes('top: -29%;'));
});

void test('the clouds and the lightning both stand still while the cover is away', (): void => {
  assert.ok(ruleBody(`${host}:not(.${VEIL.coverClass}) .storm-bank img,\n${host}:not(.${VEIL.coverClass}) .storm-flash canvas`).includes('animation-play-state: paused;'));
  assert.doesNotMatch(css, /:(is|where)\([^)]*::/);
});

void test('the light is one small picture stretched by the graphics card, never a gradient the browser paints at full size', (): void => {
  const storm: string = css.slice(css.indexOf('.storm-light {'), css.indexOf('.storm-bank {'));
  assert.doesNotMatch(storm, /gradient|::after|::before/);
});

function framesOf(name: string): readonly Frame[] {
  const from: number = css.indexOf(`@keyframes ${name} {`);
  assert.ok(from >= 0, name);
  const block: string = css.slice(css.indexOf('{', from) + 1, css.indexOf('\n}\n', from));
  return [...block.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g)].flatMap(([, at, body]: RegExpMatchArray): readonly Frame[] => (at ?? '').split(',').map((share: string): Frame => ({ at: Number.parseFloat(share), body: body ?? '' })));
}

function numbersIn(frame: Frame): readonly number[] {
  return [...(/transform:([^;]*);/.exec(frame.body)?.[1] ?? '').replace('3d', '').matchAll(/-?[\d.]+/g)].map(([found]: RegExpMatchArray): number => Number(found));
}

void test('the clouds roll on without a halt: they go round and end where they began, and no picture is turned or pushed far enough to show its edge', (): void => {
  const roll: readonly Frame[] = framesOf('storm-roll');
  assert.deepEqual(numbersIn(roll[0] ?? { at: 0, body: '' }), numbersIn(roll.at(-1) ?? { at: 1, body: '' }));
  for (const [index, frame] of roll.entries()) {
    const [aside = 9, down = 9, , turn = 9, size = 0]: readonly number[] = numbersIn(frame);
    assert.ok(Math.abs(aside) <= 2 && Math.abs(down) <= 2.4 && Math.abs(turn) <= 1.3 && size >= 1.02, `${frame.at}`);
    const [, before = down]: readonly number[] = numbersIn(roll[index - 1] ?? frame);
    const [last = aside]: readonly number[] = numbersIn(roll[index - 1] ?? frame);
    assert.ok(index === 0 || Math.hypot(aside - last, down - before) > 0.9, `the clouds stand still at ${frame.at}`);
  }
});

void test('lightning lights the clouds within two seconds of a wait, however little is loaded, and never flashes three times in one second', (): void => {
  const tokens: string = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
  const drift: number = Number(/--drift-ms: (\d+)ms/.exec(tokens)?.[1]);
  const loop: number = drift * Number(/storm-flash calc\(var\(--drift-ms\) \* ([\d.]+)\)/.exec(css)?.[1]);
  const bright: readonly number[] = framesOf('storm-flash').filter((frame: Frame): boolean => Number(/opacity: ([\d.]+)/.exec(frame.body)?.[1]) > 0.5).map((frame: Frame): number => (frame.at / 100) * loop);
  assert.ok((bright[0] ?? Infinity) < 2000, `${bright[0]}`);
  for (const at of bright) assert.ok(bright.filter((other: number): boolean => other >= at && other < at + 1000).length <= 2);
  assert.doesNotMatch(ruleBody('.storm-flash canvas'), /--storm-share/);
});

void test('the light takes longer to settle than one step of the load, so it goes on growing while the next step is on its way', (): void => {
  const settle: string = 'calc(var(--spring-smooth-ms) * 2.5) var(--spring-smooth)';
  assert.deepEqual(transitions(ruleBody(`${covered} .storm-light`)), [`opacity ${settle}`, `transform ${settle}`]);
  assert.deepEqual(transitions(ruleBody('.storm-thread')), [`transform ${settle}`]);
});

void test('a short load never flashes the progress line: it waits until the storm has been closed for a while', (): void => {
  const [shown] = transitions(ruleBody(`${covered} .storm-rule`));
  assert.equal(shown, 'opacity var(--spring-smooth-ms) var(--spring-smooth) calc(var(--spring-bouncy-ms) + var(--spring-smooth-ms) * 2)');
});

void test('both covers of the game are the same storm, and a resumed lobby starts under it', (): void => {
  assert.ok(ruleBody('#fade,\n.lobby-veil').includes('inset: 0;'));
  assert.ok(ruleBody('html.lobby-resume .lobby-veil').includes('visibility: visible;'));
  assert.ok(ruleBody('html.lobby-resume .lobby-veil').includes('background: #05070b;'));
  assert.ok(ruleBody('.storm-base').includes('background-color: #05070b;'));
});
