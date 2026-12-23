import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CoverPace, FramePacer, GpuWork } from './paced-work.ts';
import { coverPace, gpuPaced } from './paced-work.ts';

const FRAME_MS: number = 16;
const STEP_MS: number = 80;

interface SlowCard {
  readonly timer: FramePacer;
  readonly gpu: GpuWork;
  readonly send: () => void;
  readonly left: () => number;
}

function slowCard(): SlowCard {
  let frames: number = 0;
  let busyUntil: number = 0;
  const ends: number[] = [];
  const now = (): number => frames * FRAME_MS;
  return {
    timer: {
      now,
      next(): Promise<void> {
        frames += 1;
        return Promise.resolve();
      },
    },
    gpu: {
      mark(): number {
        ends.push(busyUntil);
        return ends.length - 1;
      },
      finished: (ticket: number): boolean => now() >= (ends[ticket] ?? 0),
    },
    send: (): void => {
      busyUntil = Math.max(now(), busyUntil) + STEP_MS;
    },
    left: (): number => Math.max(0, busyUntil - now()),
  };
}

async function idleGaps({ send, left }: SlowCard, behind: () => Promise<boolean>, steps: number): Promise<number> {
  let gaps: number = 0;
  const step = async (at: number): Promise<void> => {
    if (at === steps) return;
    if (at > 1 && left() === 0) gaps += 1;
    send();
    assert.ok(left() <= STEP_MS * 2, `${left()} ms are waiting`);
    await behind();
    await step(at + 1);
  };
  await step(0);
  return gaps;
}

void test('under a cover the next step is already waiting when one ends, so the graphics card never idles, and never more than one waits', async (): Promise<void> => {
  const card: SlowCard = slowCard();
  const { pacer }: CoverPace = coverPace(card.timer, card.gpu, (): boolean => true);
  const behind: (() => Promise<boolean>) | undefined = pacer.nextBehind;
  assert.ok(behind !== undefined);
  assert.equal(await idleGaps(card, behind, 6), 0);
  await pacer.next();
  assert.equal(card.left(), 0);
});

async function endsBeforeNext(card: SlowCard, pacer: FramePacer): Promise<void> {
  card.send();
  const trailing: Promise<boolean> | undefined = pacer.nextBehind?.();
  assert.equal(await trailing, false);
  assert.equal(card.left(), 0);
}

void test('in view every step is finished before the next one is sent', async (): Promise<void> => {
  const card: SlowCard = slowCard();
  await endsBeforeNext(card, coverPace(card.timer, card.gpu, (): boolean => false).pacer);
  await endsBeforeNext(card, gpuPaced(card.timer, card.gpu));
});
