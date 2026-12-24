import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { glideAt, glideTo, gliding, PLAIN_SPRING, springAt, springStops } from './spring-token.ts';
import type { Glide, Spring } from './spring-token.ts';

const css: string = readFileSync(new URL('./hud.css', import.meta.url), 'utf8');

function token(name: string): string {
  return must(new RegExp(`--${name}: (linear\\([^)]*\\));`).exec(css)?.[1], name);
}

void test('every shared spring reads from its token, starts at nothing and ends at rest', (): void => {
  for (const name of ['spring-snappy', 'spring-smooth', 'spring-bouncy']) {
    const spring: Spring = { ms: 100, stops: springStops(token(name)) };
    assert.ok(spring.stops.length > 15, name);
    assert.equal(springAt(spring, 0), 0);
    assert.equal(springAt(spring, 100), 1);
    assert.equal(springAt(spring, 5000), 1);
  }
  assert.ok(Math.max(...springStops(token('spring-bouncy'))) > 1.1);
});

void test('a curve that cannot be read falls back to a plain spring', (): void => {
  for (const curve of ['', 'ease-out', 'linear(1)', 'linear(0, wide, 1)']) assert.equal(springStops(curve), PLAIN_SPRING.stops);
});

void test('a glide turned back halfway goes on from where it is', (): void => {
  const spring: Spring = { ms: 100, stops: [0, 1] };
  const up: Glide = glideTo({ from: 0, to: 0, since: 0 }, 1, spring, 0);
  assert.equal(glideAt(up, spring, 40), 0.4);
  const down: Glide = glideTo(up, 0, spring, 40);
  assert.equal(glideAt(down, spring, 40), 0.4);
  assert.equal(glideAt(down, spring, 140), 0);
  assert.equal(glideTo(down, 0, spring, 90), down);
  assert.ok(gliding(down, spring, 139) && !gliding(down, spring, 140));
});
