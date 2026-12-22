import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameTicks, PaintRehearsal } from './paint-rehearsal.ts';
import { PAINT_REHEARSAL, REHEARSAL_FRAMES, createPaintRehearsal, glowSizes } from './paint-rehearsal.ts';

const INNER_GLOW_BLUR = { from: 1.1, to: 1.33 } as const;

interface Watched {
  readonly rehearsal: PaintRehearsal;
  readonly acts: string[];
}

function watched(): Watched {
  const acts: string[] = [];
  const rehearsal: PaintRehearsal = createPaintRehearsal({
    raise: (): void => void acts.push('raise'),
    spread: (): void => undefined,
    stir: (): void => undefined,
    strike: (): void => void acts.push('strike'),
  });
  return { rehearsal, acts };
}

void test('the samples stand for a few frames and are then taken away', (): void => {
  const { rehearsal, acts } = watched();
  for (let frame: number = 0; frame < REHEARSAL_FRAMES; frame += 1) rehearsal.step();
  assert.deepEqual(acts, ['raise']);
  rehearsal.step();
  assert.deepEqual(acts, ['raise', 'strike']);
});

void test('the samples are drawn once, however many places follow', (): void => {
  const { rehearsal, acts } = watched();
  for (let frame: number = 0; frame < REHEARSAL_FRAMES * 5; frame += 1) rehearsal.step();
  assert.deepEqual(acts, ['raise', 'strike']);
});

void test('a world shown early takes the samples away at once and never raises them again', (): void => {
  const { rehearsal, acts } = watched();
  rehearsal.step();
  rehearsal.clear();
  rehearsal.clear();
  rehearsal.step();
  assert.deepEqual(acts, ['raise', 'strike']);
});

void test('a world shown before any rehearsal leaves the samples for the next cover', (): void => {
  const { rehearsal, acts } = watched();
  rehearsal.clear();
  assert.deepEqual(acts, []);
  rehearsal.step();
  assert.deepEqual(acts, ['raise']);
});

interface Clock extends FrameTicks {
  readonly frames: number[];
}

function clock(lengths: readonly number[], usual: number): Clock {
  const frames: number[] = [];
  let at: number = 0;
  return {
    frames,
    next(): Promise<void> {
      const length: number = lengths[frames.length] ?? usual;
      frames.push(length);
      at += length;
      return Promise.resolve();
    },
    now: (): number => at,
  };
}

void test('a slow frame does not count, so every step of the samples is really drawn before the next', async (): Promise<void> => {
  const { rehearsal, acts } = watched();
  const slow: readonly number[] = [16, 240, 180, 16, 300, 16];
  const ticks: Clock = clock(slow, 16);
  await rehearsal.run(ticks);
  assert.deepEqual(acts, ['raise', 'strike']);
  assert.equal(ticks.frames.length, REHEARSAL_FRAMES + slow.filter((length: number): boolean => length > PAINT_REHEARSAL.calm.frameMs).length);
});

void test('a cover never waits for slow frames longer than its limit', async (): Promise<void> => {
  const { rehearsal, acts } = watched();
  const ticks: Clock = clock([], 100);
  await rehearsal.run(ticks);
  assert.deepEqual(acts, ['raise', 'strike']);
  assert.ok(ticks.now() <= PAINT_REHEARSAL.calm.mostMs + (REHEARSAL_FRAMES + 1) * 100);
});

void test('a computer that is slow all the time does not wait for the limit', async (): Promise<void> => {
  const { rehearsal } = watched();
  const ticks: Clock = clock([], 50);
  await rehearsal.run(ticks);
  assert.equal(ticks.frames.length, REHEARSAL_FRAMES);
});

void test('the sheets stand alone first, so their programs build together before the live samples ask for them', (): void => {
  const acts: string[] = [];
  const rehearsal: PaintRehearsal = createPaintRehearsal({
    raise: (): void => void acts.push('raise'),
    spread: (): void => void acts.push('spread'),
    stir: (): void => void acts.push('stir'),
    strike: (): void => void acts.push('strike'),
  });
  for (let frame: number = 0; frame < PAINT_REHEARSAL.gather; frame += 1) rehearsal.step();
  assert.deepEqual(acts, ['raise']);
  rehearsal.step();
  assert.deepEqual(acts, ['raise', 'spread']);
  for (let frame: number = 0; frame < REHEARSAL_FRAMES; frame += 1) rehearsal.step();
  assert.equal(acts.filter((act: string): boolean => act === 'spread').length, 1);
  assert.equal(acts.at(-1), 'strike');
});

void test('a frame drawn under the waiting cover does not take the samples away', async (): Promise<void> => {
  const { rehearsal, acts } = watched();
  const seen: string[][] = [];
  const inner: Clock = clock([], 16);
  await rehearsal.run({
    now: (): number => inner.now(),
    next(): Promise<void> {
      rehearsal.clear();
      rehearsal.step();
      seen.push([...acts]);
      return inner.next();
    },
  });
  assert.deepEqual(seen.slice(0, REHEARSAL_FRAMES), Array.from({ length: REHEARSAL_FRAMES }, (): string[] => ['raise']));
  await rehearsal.run(inner);
  rehearsal.step();
  assert.deepEqual(acts, ['raise', 'strike']);
});

void test('the ready glow is sampled from almost nothing up to its full size', (): void => {
  const sizes: readonly number[] = glowSizes();
  assert.equal(sizes.length, PAINT_REHEARSAL.glow.steps);
  assert.ok(sizes.every((size: number, at: number): boolean => at === 0 || size > (sizes[at - 1] ?? 0)));
  assert.ok((sizes[0] ?? 1) < 0.1);
  assert.ok((sizes.at(-1) ?? 0) >= 12);
});

void test('the glow is sampled at the size where the inner glow changes its blur, on every screen density', (): void => {
  const { from, to } = INNER_GLOW_BLUR;
  const sizes: readonly number[] = glowSizes(PAINT_REHEARSAL.fineGlow);
  const densities: readonly number[] = [1, 1.25, 1.5, 2, 3];
  for (const density of densities) assert.ok(sizes.some((size: number): boolean => size * density > from && size * density < to), `no glow sample on a screen of density ${density}`);
});
