import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STORM_COVER } from './cover/storm-cover.ts';
import { VEIL } from './veil.ts';

const css: string = readFileSync(new URL('./veil.css', import.meta.url), 'utf8');
const host: string = `.${STORM_COVER.hostClass}`;
const covered: string = `${host}.${VEIL.coverClass}`;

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
  for (const selector of ['.storm-base', '.storm-light', '.storm-bank', '.storm-grain', '.storm-rule']) {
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

void test('the clouds and the flicker both stand still while the cover is away', (): void => {
  assert.ok(ruleBody(`${host}:not(.${VEIL.coverClass}) .storm-bank img,\n${host}:not(.${VEIL.coverClass}) .storm-light canvas`).includes('animation-play-state: paused;'));
  assert.doesNotMatch(css, /:(is|where)\([^)]*::/);
});

void test('the light is one small picture stretched by the graphics card, never a gradient the browser paints at full size', (): void => {
  const storm: string = css.slice(css.indexOf('.storm-light {'), css.indexOf('.storm-bank {'));
  assert.doesNotMatch(storm, /gradient|::after|::before/);
});

void test('a short load never flashes the progress line: it waits until the storm has been closed for a while', (): void => {
  const [shown] = transitions(ruleBody(`${covered} .storm-rule`));
  assert.equal(shown, 'opacity var(--spring-smooth-ms) var(--spring-smooth) calc(var(--spring-bouncy-ms) + var(--spring-snappy-ms))');
});

void test('both covers of the game are the same storm, and a resumed lobby starts under it', (): void => {
  assert.ok(ruleBody('#fade,\n.lobby-veil').includes('inset: 0;'));
  assert.ok(ruleBody('html.lobby-resume .lobby-veil').includes('visibility: visible;'));
  assert.ok(ruleBody('html.lobby-resume .lobby-veil').includes('background: #05070b;'));
  assert.ok(ruleBody('.storm-base').includes('background-color: #05070b;'));
});
