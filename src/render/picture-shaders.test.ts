import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Picture } from '../../sim/pictures.ts';
import type { PrimeOwner, PrimeProgram } from '../three-kit/program-prime.ts';
import type { FramePacer } from './paced-work.ts';
import { learnPaced, primeReady } from './picture-shaders.ts';

interface Compiled extends PrimeProgram {
  ready: boolean;
  uses: number;
  isReady(): boolean;
}

function compiled(ready: boolean): Compiled {
  const made: Compiled = {
    ready,
    uses: 0,
    isReady: (): boolean => made.ready,
    getUniforms: (): void => {
      made.uses += 1;
    },
  };
  return made;
}

const picture = (key: string): Picture => ({ key, source: { kind: 'held', attachment: key } });

void test('pictures are learned one per frame and never two at once', async (): Promise<void> => {
  const log: string[] = [];
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      log.push('frame');
      return Promise.resolve();
    },
  };
  await learnPaced([{ frame: 'a', picture: picture('axe') }, { frame: 'a', picture: picture('helm') }, { frame: 'b', picture: picture('helm') }], async (frame: string, learned: Picture): Promise<void> => {
    log.push(`start ${frame} ${learned.key}`);
    await Promise.resolve();
    log.push(`end ${learned.key}`);
  }, pacer);
  assert.deepEqual(log, ['frame', 'start a axe', 'end axe', 'frame', 'start a helm', 'end helm', 'frame', 'start b helm', 'end helm']);
});

void test('one ready shader is primed per frame and a slow shader can finish later', (): void => {
  const first: Compiled = compiled(true);
  const slow: Compiled = compiled(false);
  const last: Compiled = compiled(true);
  const owner: PrimeOwner = { info: { programs: [first, slow, last] } };
  assert.equal(primeReady(owner), 1);
  assert.deepEqual([first.uses, slow.uses, last.uses], [1, 0, 0]);
  assert.equal(primeReady(owner), 1);
  assert.deepEqual([first.uses, slow.uses, last.uses], [1, 0, 1]);
  slow.ready = true;
  assert.equal(primeReady(owner), 1);
  assert.equal(primeReady(owner), 0);
  assert.deepEqual([first.uses, slow.uses, last.uses], [1, 1, 1]);
});

void test('a studio that is not open has nothing to use', (): void => {
  assert.equal(primeReady(null), 0);
});
