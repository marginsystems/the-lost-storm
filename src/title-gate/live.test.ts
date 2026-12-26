import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../../test/backend-support.ts';
import { loadGatePictures } from './live.ts';
import type { GateUrls } from './orders.ts';

const URLS: GateUrls = { plate: 'plate', shares: 'shares', depth: 'depth', sky: 'sky', far: 'far', posts: 'posts', doors: 'doors', relief: 'relief', bars: 'bars', passage: 'passage' };

interface Picture {
  readonly name: string;
  close(): void;
}

function fetchBlob(name: string): Promise<Blob> {
  return Promise.resolve(new Blob([name]));
}

void test('gate downloads overlap but retain just one decoded image through each upload', async (): Promise<void> => {
  let live: number = 0;
  let requests: number = 0;
  const pictures = await loadGatePictures(
    URLS,
    (name: string): Promise<Blob> => {
      requests += 1;
      return fetchBlob(name);
    },
    async (blob: Blob): Promise<Picture> => {
      assert.equal(requests, Object.keys(URLS).length);
      assert.equal(live, 0);
      live += 1;
      return { name: await blob.text(), close: (): void => { live -= 1; } };
    },
    (picture: Picture, grey: boolean, mipped: boolean): string => {
      assert.equal(live, 1);
      assert.equal(grey, ['shares', 'relief'].includes(picture.name));
      assert.equal(mipped, !['shares', 'depth'].includes(picture.name));
      return picture.name;
    },
  );
  assert.deepEqual(pictures, URLS);
  assert.equal(live, 0);
});

void test('a failed gate upload releases the image and stops further decoding', async (): Promise<void> => {
  let closed: number = 0;
  await assert.rejects(loadGatePictures(URLS, fetchBlob, async (blob: Blob): Promise<Picture> => ({
    name: await blob.text(),
    close: (): void => { closed += 1; },
  }), (picture: Picture): string => {
    if (picture.name === 'shares') throw new Error('upload failed');
    return picture.name;
  }), /upload failed/);
  assert.equal(closed, 2);
});

void test('the first available picture uploads while larger downloads are still in flight', async (): Promise<void> => {
  let arrive: ((plate: Blob) => void) | undefined;
  const plate: Promise<Blob> = new Promise<Blob>((resolve: (plate: Blob) => void): void => {
    arrive = resolve;
  });
  const uploaded: string[] = [];
  const ready = loadGatePictures(URLS, (name: string): Promise<Blob> => name === 'plate' ? plate : fetchBlob(name),
    async (blob: Blob): Promise<Picture> => ({ name: await blob.text(), close: (): void => undefined }),
    (picture: Picture): string => {
      uploaded.push(picture.name);
      return picture.name;
    });
  await settle();
  assert.equal(uploaded[0], 'shares');
  arrive?.(await fetchBlob('plate'));
  assert.deepEqual(await ready, URLS);
  assert.equal(uploaded.at(-1), 'plate');
});
