import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import type { ImageStart, SharedImage, SharedImages } from './shared-images.ts';
import { createSharedImages } from './shared-images.ts';

interface Pending {
  readonly url: string;
  readonly texture: Texture;
  arrive(flipY: boolean): void;
  fail(): void;
}

interface Fake {
  readonly images: SharedImages;
  readonly started: Pending[];
  readonly settled: Texture[];
}

function fake(): Fake {
  const started: Pending[] = [];
  const settled: Texture[] = [];
  const start: ImageStart = (url: string, loaded: (texture: Texture) => void, failed: () => void): Texture => {
    const texture: Texture = new Texture();
    started.push({
      url,
      texture,
      arrive(flipY: boolean): void {
        texture.image = { width: 4, height: 4 };
        texture.flipY = flipY;
        loaded(texture);
      },
      fail: failed,
    });
    return texture;
  };
  return { started, settled, images: createSharedImages(start, (texture: Texture): void => void settled.push(texture)) };
}

function nth(started: readonly Pending[], index: number): Pending {
  const pending: Pending | undefined = started[index];
  if (pending === undefined) throw new Error('nothing started loading');
  return pending;
}

function first(started: readonly Pending[]): Pending {
  return nth(started, 0);
}

void test('one file asked for twice is fetched once, and both textures draw from the one image', async (): Promise<void> => {
  const { images, started, settled }: Fake = fake();
  const a: SharedImage = images.use('dirt.webp');
  const b: SharedImage = images.use('dirt.webp');
  assert.equal(started.length, 1);
  assert.notEqual(a.texture, b.texture);
  assert.equal(a.texture.source, b.texture.source);
  first(started).arrive(false);
  await Promise.all([a.done, b.done]);
  assert.equal(settled.length, 1);
  for (const shared of [a, b]) {
    assert.deepEqual(shared.texture.image, { width: 4, height: 4 });
    assert.equal(shared.texture.flipY, false);
    assert.ok(shared.texture.version > 0);
  }
});

void test('a texture is not marked for upload before its image arrives', (): void => {
  const { images }: Fake = fake();
  const shared: SharedImage = images.use('dirt.webp');
  assert.equal(shared.texture.version, 0);
});

void test('different files are fetched separately', (): void => {
  const { images, started }: Fake = fake();
  images.use('dirt.webp');
  images.use('iron.webp');
  assert.deepEqual(
    started.map((pending: Pending): string => pending.url),
    ['dirt.webp', 'iron.webp'],
  );
});

void test('the image is let go only when the last texture drawing from it is disposed, and a later ask fetches it again', (): void => {
  const { images, started }: Fake = fake();
  const a: SharedImage = images.use('dirt.webp');
  const b: SharedImage = images.use('dirt.webp');
  let baseGone: number = 0;
  first(started).texture.addEventListener('dispose', (): void => {
    baseGone += 1;
  });
  a.texture.dispose();
  a.texture.dispose();
  assert.equal(baseGone, 0);
  assert.equal(images.held(), 1);
  b.texture.dispose();
  assert.equal(baseGone, 1);
  assert.equal(images.held(), 0);
  images.use('dirt.webp');
  assert.equal(started.length, 2);
});

void test('a file that failed is fetched again when somebody asks for the picture, and every texture made before shows it then', async (): Promise<void> => {
  const { images, started }: Fake = fake();
  const a: SharedImage = images.use('dirt.webp');
  const b: SharedImage = images.use('dirt.webp');
  const early: Promise<boolean> = a.whole();
  assert.equal(started.length, 1);
  first(started).fail();
  assert.equal(await early, false);
  const again: Promise<boolean> = a.whole();
  const other: Promise<boolean> = b.whole();
  assert.equal(started.length, 2);
  nth(started, 1).arrive(false);
  assert.deepEqual(await Promise.all([again, other]), [true, true]);
  for (const { texture } of [a, b]) {
    assert.deepEqual(texture.image, { width: 4, height: 4 });
    assert.ok(texture.version > 0);
  }
  assert.equal(await a.whole(), true);
  assert.equal(started.length, 2);
});

void test('a new texture of a file that failed fetches it again, and a texture let go meanwhile stays let go', async (): Promise<void> => {
  const { images, started }: Fake = fake();
  const gone: SharedImage = images.use('dirt.webp');
  const kept: SharedImage = images.use('dirt.webp');
  first(started).fail();
  await kept.done;
  gone.texture.dispose();
  const fresh: SharedImage = images.use('dirt.webp');
  assert.equal(started.length, 2);
  nth(started, 1).arrive(false);
  assert.deepEqual(await Promise.all([kept.whole(), fresh.whole(), gone.whole()]), [true, true, false]);
  assert.equal(gone.texture.version, 0);
  assert.equal(images.held(), 1);
});

void test('a file that fails to load still settles, leaving the texture empty and unmarked', async (): Promise<void> => {
  const { images, started, settled }: Fake = fake();
  const shared: SharedImage = images.use('missing.webp');
  first(started).fail();
  await shared.done;
  assert.equal(settled.length, 0);
  assert.equal(shared.texture.version, 0);
});
