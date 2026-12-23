import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ratioQuery, watchRatio } from './screen-ratio.ts';
import type { RatioQuery } from './screen-ratio.ts';

void test('a window moved to a sharper screen is heard each time, though its size never changes', (): void => {
  let ratio: number = 1;
  let changes: number = 0;
  const asked: { readonly media: string; readonly heard: () => void }[] = [];
  const query = (media: string): RatioQuery => ({
    addEventListener: (_kind: 'change', heard: () => void): void => {
      asked.push({ media, heard });
    },
  });
  watchRatio({ ratio: (): number => ratio, query }, (): void => {
    changes += 1;
  });
  assert.deepEqual(asked.map(({ media }): string => media), [ratioQuery(1)]);
  ratio = 2;
  asked.at(-1)?.heard();
  ratio = 1.5;
  asked.at(-1)?.heard();
  assert.equal(changes, 2);
  assert.deepEqual(asked.map(({ media }): string => media), ['(resolution: 1dppx)', '(resolution: 2dppx)', '(resolution: 1.5dppx)']);
});
