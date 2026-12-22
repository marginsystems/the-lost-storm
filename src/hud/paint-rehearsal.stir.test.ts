import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { PaintRehearsal } from './paint-rehearsal.ts';
import { PAINT_REHEARSAL, REHEARSAL_FRAMES, createPaintRehearsal } from './paint-rehearsal.ts';

interface StirredAt {
  readonly frame: number;
  readonly turn: number;
}

function stirs(frames: number): readonly StirredAt[] {
  const seen: StirredAt[] = [];
  let frame: number = 0;
  const rehearsal: PaintRehearsal = createPaintRehearsal({
    raise: (): void => undefined,
    spread: (): void => undefined,
    stir: (turn: number): void => void seen.push({ frame, turn }),
    strike: (): void => undefined,
  });
  for (frame = 1; frame <= frames; frame += 1) rehearsal.step();
  return seen;
}

void test('the samples are left alone until their first full drawing is done', (): void => {
  assert.deepEqual(stirs(PAINT_REHEARSAL.gather + PAINT_REHEARSAL.settle), []);
});

void test('every small repaint gets frames of its own before the next one', (): void => {
  const { gather, settle, hold, turns } = PAINT_REHEARSAL;
  const expected: readonly StirredAt[] = Array.from({ length: turns }, (_: unknown, at: number): StirredAt => ({ frame: gather + settle + (at + 1) * hold, turn: at + 1 }));
  assert.deepEqual(stirs(REHEARSAL_FRAMES * 2), expected);
});

void test('the last repaint is still standing for its frames before the samples go', (): void => {
  const last: StirredAt = stirs(REHEARSAL_FRAMES).at(-1) ?? { frame: REHEARSAL_FRAMES, turn: 0 };
  assert.equal(last.turn, PAINT_REHEARSAL.turns);
  assert.ok(REHEARSAL_FRAMES - last.frame >= PAINT_REHEARSAL.hold - 1);
});

void test('the styles repaint something on every turn', (): void => {
  const css: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');
  for (let turn: number = 1; turn <= PAINT_REHEARSAL.turns; turn += 1) assert.ok(css.includes(`[data-stir='${turn}']`), `turn ${turn} changes nothing`);
});
