import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Loader, Texture } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { createEmbeddedImages, embeddedImagesOf } from './embedded-images.ts';
import type { EmbeddedImages, ImageParser } from './embedded-images.ts';

interface FakeImage {
  readonly bufferView?: number;
  readonly mimeType?: string;
  readonly uri?: string;
}

interface FakeFile {
  readonly parser: ImageParser;
  readonly decoded: () => number;
  texture(index: number): Promise<Texture>;
}

const textDigest = (bytes: ArrayBuffer): Promise<string> => Promise.resolve(new TextDecoder().decode(bytes));

function fakeFile(images: readonly FakeImage[], views: readonly string[], fail: ReadonlySet<number> = new Set<number>()): FakeFile {
  const sourceCache: Record<number, Promise<Texture>> = {};
  let decoded: number = 0;
  const loadImageSource = (index: number, loader: Loader): Promise<Texture> => {
    assert.ok(loader instanceof Loader);
    const cached: Promise<Texture> | undefined = sourceCache[index];
    if (cached !== undefined) return cached.then((texture: Texture): Texture => texture.clone());
    decoded += 1;
    const promise: Promise<Texture> = fail.has(index) ? Promise.reject(new Error('broken picture')) : Promise.resolve(new Texture());
    sourceCache[index] = promise;
    return promise;
  };
  const parser: ImageParser & { readonly json: unknown; readonly sourceCache: Record<number, Promise<Texture>> } = {
    json: { images },
    sourceCache,
    textureLoader: new Loader(),
    getDependency: (type: 'bufferView', index: number): Promise<unknown> => {
      assert.equal(type, 'bufferView');
      return Promise.resolve(new TextEncoder().encode(views[index] ?? '').buffer);
    },
    loadImageSource,
  };
  return { parser, decoded: (): number => decoded, texture: (index: number): Promise<Texture> => loadImageSource(index, parser.textureLoader) };
}

async function load(images: EmbeddedImages, file: FakeFile): Promise<void> {
  await images.plugin(file.parser).beforeRoot();
}

void test('a picture embedded in two files is decoded once and both textures share it', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  await load(images, first);
  await load(images, second);
  const [a, b] = await Promise.all([first.texture(0), second.texture(0)]);
  assert.equal(first.decoded() + second.decoded(), 1);
  assert.equal(a.source, b.source);
  assert.notEqual(a, b);
  assert.equal(images.reused(), 1);
});

void test('different pictures are decoded apart', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['hair']);
  await load(images, first);
  await load(images, second);
  const [a, b] = await Promise.all([first.texture(0), second.texture(0)]);
  assert.equal(first.decoded() + second.decoded(), 2);
  assert.notEqual(a.source, b.source);
});

void test('the same bytes under another picture type are not shared', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/jpeg' }], ['skin']);
  await load(images, first);
  await load(images, second);
  await Promise.all([first.texture(0), second.texture(0)]);
  assert.equal(first.decoded() + second.decoded(), 2);
});

void test('two files loading at the same time still share one decode', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/webp' }], ['bark']);
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/webp' }], ['bark']);
  await Promise.all([load(images, first), load(images, second)]);
  const [a, b] = await Promise.all([first.texture(0), second.texture(0)]);
  assert.equal(first.decoded() + second.decoded(), 1);
  assert.equal(a.source, b.source);
});

void test('a picture listed twice in one file loads without waiting on itself', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const file: FakeFile = fakeFile(
    [
      { bufferView: 0, mimeType: 'image/png' },
      { bufferView: 1, mimeType: 'image/png' },
    ],
    ['skin', 'skin'],
  );
  await load(images, file);
  const [a, b] = await Promise.all([file.texture(0), file.texture(1)]);
  assert.equal(file.decoded(), 1);
  assert.equal(a.source, b.source);
});

void test('a file whose shared picture failed to load decodes its own copy', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const broken: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin'], new Set<number>([0]));
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  await Promise.all([load(images, broken), load(images, second)]);
  await assert.rejects(broken.texture(0));
  const texture: Texture = await second.texture(0);
  assert.ok(texture instanceof Texture);
  assert.equal(second.decoded(), 1);
  assert.equal(images.reused(), 0);
});

void test('a picture that failed for one file is decoded afresh by the next file to load it', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages(textDigest);
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin'], new Set<number>([0]));
  await load(images, first);
  await assert.rejects(first.texture(0));
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  await load(images, second);
  await second.texture(0);
  assert.equal(second.decoded(), 1);
  assert.equal(images.reused(), 0);
});

void test('a picture that cannot be hashed is left to three, as on a page without crypto.subtle', async (): Promise<void> => {
  const images: EmbeddedImages = createEmbeddedImages((): Promise<string> => Promise.reject(new TypeError('crypto.subtle is undefined')));
  const first: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  const second: FakeFile = fakeFile([{ bufferView: 0, mimeType: 'image/png' }], ['skin']);
  await load(images, first);
  await load(images, second);
  const [a, b] = await Promise.all([first.texture(0), second.texture(0)]);
  assert.ok(a instanceof Texture && b instanceof Texture);
  assert.equal(first.decoded() + second.decoded(), 2);
  assert.equal(images.reused(), 0);
});

void test('only pictures stored inside the file as PNG, JPEG or WebP are shared', (): void => {
  const found = embeddedImagesOf({
    images: [{ bufferView: 0, mimeType: 'image/png' }, { uri: 'skin.png' }, { bufferView: 1, mimeType: 'image/ktx2' }, { bufferView: 2, mimeType: 'image/jpeg' }, null],
  });
  assert.deepEqual(
    found.map((image): number => image.index),
    [0, 3],
  );
  assert.deepEqual(embeddedImagesOf(null), []);
  assert.deepEqual(embeddedImagesOf({ images: 'none' }), []);
});

void test('three still checks its own picture cache first and hands out clones from it', (): void => {
  const loader: string = threeSource('..', 'examples', 'jsm', 'loaders', 'GLTFLoader.js');
  assert.deepEqual(
    missingLines(loader, [
      'this.sourceCache = {};',
      'if ( this.sourceCache[ sourceIndex ] !== undefined ) {',
      'return this.sourceCache[ sourceIndex ].then( ( texture ) => texture.clone() );',
      'this.sourceCache[ sourceIndex ] = promise;',
      'return ext.beforeRoot && ext.beforeRoot();',
      "sourceURI = parser.getDependency( 'bufferView', sourceDef.bufferView ).then( function ( bufferView ) {",
      "case 'bufferView':",
      'let loader = this.textureLoader;',
    ]),
    [],
  );
  assert.ok(loader.indexOf('return ext.beforeRoot && ext.beforeRoot();') < loader.indexOf("parser.getDependencies( 'scene' ),"));
});

void test('three still copies a texture by sharing its source', (): void => {
  assert.deepEqual(missingLines(threeSource('textures', 'Texture.js'), ['this.source = source.source;']), []);
});
