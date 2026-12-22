import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./hud-cluster.css', import.meta.url), 'utf8');
const source: string = readFileSync(new URL('./hud-cluster.ts', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

void test('the plate paints no globe socket of its own, so a globe that is not shown yet leaves no dark hole', (): void => {
  const plate: string = ruleBody('.hud-plate');
  assert.ok(plate.includes('linear-gradient'), plate);
  assert.ok(!plate.includes('radial-gradient'), plate);
  assert.ok(ruleBody('.hud-socket').includes('var(--cl-socket)'));
});

void test('each socket comes and goes with the globe that sits in it', (): void => {
  for (const kind of ['life', 'mana']) assert.ok(source.includes(`tagPart(el('div', 'hud-socket ${kind}', plate), '${kind}')`), kind);
});

void test('the phone strip under the skills fades out while the HUD is closed', (): void => {
  assert.ok(ruleBody('body.touch .hud-bottom::before').includes('opacity var(--spring-smooth-ms) var(--spring-smooth)'));
  assert.ok(css.includes("body.touch[data-hud-gate='closed'] .hud-bottom::before,\nbody.touch[data-hud-gate='closing'] .hud-bottom::before {\n  opacity: 0;"));
});
