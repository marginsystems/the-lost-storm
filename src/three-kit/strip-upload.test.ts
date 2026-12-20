import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataTexture, NearestFilter, Texture } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { StripPlatform, StripRenderer, StripRows, StripState, TextureStrips } from './strip-upload.ts';
import { STRIP_UPLOAD, stripPlan, stripRows, stripUpload } from './strip-upload.ts';

interface Write {
  readonly from: number;
  readonly rows: number;
  readonly skipRows: number;
}

interface FakeGl {
  readonly TEXTURE0: number;
  readonly ACTIVE_TEXTURE: number;
  readonly TEXTURE_2D: number;
  readonly UNPACK_ALIGNMENT: number;
  readonly UNPACK_SKIP_ROWS: number;
  readonly UNPACK_FLIP_Y_WEBGL: number;
  readonly UNPACK_PREMULTIPLY_ALPHA_WEBGL: number;
  readonly RGBA: number;
  readonly UNSIGNED_BYTE: number;
  readonly writes: Write[];
  readonly unpacked: (number | boolean | undefined)[][];
  readonly mipmaps: number[];
  texSubImage2D(...args: readonly unknown[]): void;
  generateMipmap(target: number): void;
}

interface Bind {
  readonly texture: WebGLTexture;
  readonly unit: number;
}

interface Bench {
  readonly renderer: StripRenderer;
  readonly gl: FakeGl;
  readonly target: WebGLTexture;
  readonly platform: StripPlatform;
  readonly readyAtInit: boolean[];
  readonly store: Map<number, number | boolean>;
  readonly binds: Bind[];
}

const GL = { TEXTURE0: 0x84c0, ACTIVE_TEXTURE: 0x84e0, TEXTURE_2D: 0x0de1, UNPACK_ALIGNMENT: 0x0cf5, UNPACK_SKIP_ROWS: 0x0cf3, UNPACK_FLIP_Y_WEBGL: 0x9240, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401 } as const;

function bitmapOf(width: number, height: number): ImageBitmap {
  return { width, height, close(): void {} };
}

function bench(bitmap: ImageBitmap): Bench {
  const store: Map<number, number | boolean> = new Map<number, number | boolean>();
  const target: WebGLTexture = {};
  const held: Map<unknown, { __webglTexture: WebGLTexture }> = new Map<unknown, { __webglTexture: WebGLTexture }>();
  const readyAtInit: boolean[] = [];
  const created: Set<WebGLTexture> = new Set<WebGLTexture>();
  const bySource: Map<unknown, WebGLTexture> = new Map<unknown, WebGLTexture>();
  const gl: FakeGl = {
    ...GL,
    writes: [],
    unpacked: [],
    mipmaps: [],
    texSubImage2D(...args: readonly unknown[]): void {
      const from: unknown = args[3];
      const rows: unknown = args[5];
      const skip: number | boolean | undefined = store.get(GL.UNPACK_SKIP_ROWS);
      if (typeof from !== 'number' || typeof rows !== 'number' || args[8] !== bitmap) throw new Error('not a strip of the image');
      gl.writes.push({ from, rows, skipRows: typeof skip === 'number' ? skip : 0 });
      gl.unpacked.push([store.get(GL.UNPACK_FLIP_Y_WEBGL), store.get(GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL)]);
    },
    generateMipmap(kind: number): void {
      gl.mipmaps.push(kind);
    },
  };
  const binds: Bind[] = [];
  const active = (): number => {
    const unit: number | boolean | undefined = store.get(GL.ACTIVE_TEXTURE);
    return typeof unit === 'number' ? unit : GL.TEXTURE0;
  };
  const state: StripState = {
    activeTexture(slot: number): void {
      store.set(GL.ACTIVE_TEXTURE, slot);
    },
    bindTexture: (_type: number, texture: WebGLTexture, slot?: number): void => {
      if (slot !== undefined) store.set(GL.ACTIVE_TEXTURE, slot);
      binds.push({ texture, unit: active() });
    },
    unbindTexture(): void {},
    pixelStorei(name: number, value: number | boolean): void {
      store.set(name, value);
    },
    getParameter(name: number): unknown {
      return name === GL.ACTIVE_TEXTURE ? active() : (store.get(name) ?? 0);
    },
  };
  const renderer: StripRenderer = {
    properties: { get: (object: unknown): unknown => held.get(object) },
    state,
    capabilities: { maxTextureSize: 4096 },
    initTexture(texture: Texture): void {
      readyAtInit.push(texture.source.dataReady);
      const made: WebGLTexture = bySource.get(texture.source) ?? (created.size === 0 ? target : {});
      created.add(made);
      bySource.set(texture.source, made);
      held.set(texture, { __webglTexture: made });
      renderer.state.bindTexture(GL.TEXTURE_2D, made);
    },
    getContext: (): unknown => gl,
  };
  const platform: StripPlatform = {
    bitmap: (image: unknown): image is ImageBitmap => image === bitmap,
    webgl2: (context: unknown): context is WebGL2RenderingContext => context === gl,
    glTexture: (value: unknown): value is WebGLTexture => [...created].some((made: WebGLTexture): boolean => made === value),
  };
  return { renderer, gl, target, platform, readyAtInit, store, binds };
}

function loaded(bitmap: ImageBitmap): Texture {
  const texture: Texture = new Texture(bitmap);
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

function started(strips: TextureStrips | null): TextureStrips {
  if (strips === null) throw new Error('the texture was not striped');
  return strips;
}

void test('a wide image is cut into strips of whole rows that cover it once, each within the strip budget', (): void => {
  const strips: readonly StripRows[] = stripRows(2048, 2048);
  assert.deepEqual(strips, [
    { from: 0, rows: 512 },
    { from: 512, rows: 512 },
    { from: 1024, rows: 512 },
    { from: 1536, rows: 512 },
  ]);
  for (const strip of stripRows(3000, 1000)) assert.ok(strip.rows * 3000 * STRIP_UPLOAD.bytesPerTexel <= STRIP_UPLOAD.stripBytes);
  const odd: readonly StripRows[] = stripRows(3000, 1000);
  assert.equal(odd.reduce((sum: number, strip: StripRows): number => sum + strip.rows, 0), 1000);
});

void test('only a loaded bitmap bigger than one strip, drawn the way three draws it whole, is striped', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { platform } = bench(bitmap);
  assert.notEqual(stripPlan(loaded(bitmap), 4096, platform), null);
  assert.equal(stripPlan(loaded(bitmapOf(1024, 1024)), 4096, { ...platform, bitmap: (image: unknown): image is ImageBitmap => image !== null }), null);
  const flipped: Texture = loaded(bitmap);
  flipped.flipY = true;
  assert.equal(stripPlan(flipped, 4096, platform), null);
  const unloaded: Texture = new Texture(bitmap);
  assert.equal(stripPlan(unloaded, 4096, platform), null);
  const withMips: Texture = loaded(bitmap);
  withMips.mipmaps = [{ data: new Uint8Array(4), width: 1, height: 1 }];
  assert.equal(stripPlan(withMips, 4096, platform), null);
  assert.equal(stripPlan(loaded(bitmap), 1024, platform), null);
  const data: DataTexture = new DataTexture(new Uint8Array(2048 * 1024 * 4), 2048, 1024);
  data.needsUpdate = true;
  assert.equal(stripPlan(data, 4096, { ...platform, bitmap: (image: unknown): image is ImageBitmap => image !== null }), null);
});

void test('three allocates the texture without its pixels, then each step writes one strip and the last builds the mipmaps', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, platform, readyAtInit, store } = bench(bitmap);
  const texture: Texture = loaded(bitmap);
  const strips: TextureStrips = started(stripUpload(renderer, texture, platform));
  assert.deepEqual(readyAtInit, [false]);
  assert.equal(texture.source.dataReady, true);
  assert.deepEqual(gl.writes, []);
  const done: boolean[] = [strips.next(), strips.next(), strips.next(), strips.next()];
  assert.deepEqual(done, [false, false, false, true]);
  assert.deepEqual(gl.writes, [
    { from: 0, rows: 512, skipRows: 0 },
    { from: 512, rows: 512, skipRows: 512 },
    { from: 1024, rows: 512, skipRows: 1024 },
    { from: 1536, rows: 512, skipRows: 1536 },
  ]);
  assert.deepEqual(gl.mipmaps, [GL.TEXTURE_2D]);
  assert.equal(store.get(GL.UNPACK_SKIP_ROWS), 0);
  assert.equal(strips.next(), true);
  assert.equal(gl.writes.length, 4);
});

void test('a texture with no mipmaps gets none built', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, platform } = bench(bitmap);
  const texture: Texture = loaded(bitmap);
  texture.minFilter = NearestFilter;
  started(stripUpload(renderer, texture, platform)).finish();
  assert.deepEqual(gl.mipmaps, []);
});

void test('binding a texture before its strips are written writes the rest in one go first, so nothing ever draws it half filled', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, target, platform } = bench(bitmap);
  const strips: TextureStrips = started(stripUpload(renderer, loaded(bitmap), platform));
  strips.next();
  renderer.state.bindTexture(GL.TEXTURE_2D, target, GL.TEXTURE0);
  assert.deepEqual(gl.writes, [
    { from: 0, rows: 512, skipRows: 0 },
    { from: 512, rows: 1536, skipRows: 512 },
  ]);
  assert.deepEqual(gl.mipmaps, [GL.TEXTURE_2D]);
  assert.equal(strips.next(), true);
  renderer.state.bindTexture(GL.TEXTURE_2D, target, GL.TEXTURE0);
  assert.equal(gl.writes.length, 2);
});

void test('a texture changed or disposed while it is being striped is left to three', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, target, platform } = bench(bitmap);
  const changed: Texture = loaded(bitmap);
  const strips: TextureStrips = started(stripUpload(renderer, changed, platform));
  strips.next();
  changed.needsUpdate = true;
  assert.equal(strips.next(), true);
  renderer.state.bindTexture(GL.TEXTURE_2D, target, GL.TEXTURE0);
  assert.equal(gl.writes.length, 1);
  const gone: Texture = loaded(bitmap);
  const dropped: TextureStrips = started(stripUpload(renderer, gone, platform));
  gone.dispose();
  assert.equal(dropped.next(), true);
  assert.equal(gl.writes.length, 1);
});

void test('three still skips the pixels of a texture whose data is not ready, and binds through the renderer state', (): void => {
  const textures: string = threeSource('renderers', 'webgl', 'WebGLTextures.js');
  const upload: string = threeFunction(textures, 'function uploadTexture( textureProperties, texture, slot )');
  assert.deepEqual(missingLines(upload, ['const dataReady = source.dataReady;', 'state.texStorage2D( _gl.TEXTURE_2D, levels, glInternalFormat, dimensions.width, dimensions.height );', 'if ( dataReady ) {', 'state.texSubImage2D( _gl.TEXTURE_2D, 0, 0, 0, glFormat, glType, image );', 'sourceProperties.__version = source.version;']), []);
  assert.deepEqual(missingLines(threeFunction(textures, 'function setTexture2D( texture, slot )'), ['state.bindTexture( _gl.TEXTURE_2D, textureProperties.__webglTexture, _gl.TEXTURE0 + slot );']), []);
  assert.deepEqual(missingLines(threeFunction(textures, 'function initTexture( textureProperties, texture )'), ['textureProperties.__webglTexture = webglTextures[ textureCacheKey ].texture;']), []);
  assert.deepEqual(missingLines(upload.slice(upload.lastIndexOf('sourceProperties.__version = source.version;')), ['textureProperties.__version = texture.version;']), []);
  assert.deepEqual(missingLines(threeFunction(textures, 'function setTexture2D( texture, slot )'), ['if ( texture.isRenderTargetTexture === false && texture.isExternalTexture !== true && texture.version > 0 && textureProperties.__version !== texture.version ) {']), []);
  const state: string = threeSource('renderers', 'webgl', 'WebGLState.js');
  assert.deepEqual(missingLines(state, ['function pixelStorei( name, value ) {', 'function getParameter( name ) {', 'pixelStorei: pixelStorei,', 'getParameter: getParameter,']), []);
});

void test('the renderer binds through its own method again once no texture is being striped', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, platform } = bench(bitmap);
  const own: StripState['bindTexture'] = renderer.state.bindTexture;
  const first: TextureStrips = started(stripUpload(renderer, loaded(bitmap), platform));
  const second: TextureStrips = started(stripUpload(renderer, loaded(bitmap), platform));
  assert.notEqual(renderer.state.bindTexture, own);
  first.finish();
  assert.notEqual(renderer.state.bindTexture, own);
  second.finish();
  assert.equal(renderer.state.bindTexture, own);
});

void test('a second texture on the same image starts no second job and writes nothing at once, so a shared image is striped once', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, platform } = bench(bitmap);
  const first: Texture = loaded(bitmap);
  const strips: TextureStrips = started(stripUpload(renderer, first, platform));
  strips.next();
  const twin: Texture = first.clone();
  twin.needsUpdate = true;
  assert.equal(stripUpload(renderer, twin, platform), strips);
  assert.equal(gl.writes.length, 1);
  while (!strips.next());
  assert.equal(gl.writes.length, 4);
});

void test('a texture bound while it is being striped still lands on the unit the caller made active', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, target, platform, binds } = bench(bitmap);
  const strips: TextureStrips = started(stripUpload(renderer, loaded(bitmap), platform));
  strips.next();
  renderer.state.activeTexture(GL.TEXTURE0 + 3);
  renderer.state.bindTexture(GL.TEXTURE_2D, target);
  assert.deepEqual(binds.at(-1), { texture: target, unit: GL.TEXTURE0 + 3 });
  assert.equal(renderer.state.getParameter(GL.ACTIVE_TEXTURE), GL.TEXTURE0 + 3);
});

void test('a texture changed while it is being striped starts a fresh job, and the stale one never lets the fresh one be bound half written', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, target, platform } = bench(bitmap);
  const texture: Texture = loaded(bitmap);
  const stale: TextureStrips = started(stripUpload(renderer, texture, platform));
  stale.next();
  texture.needsUpdate = true;
  const fresh: TextureStrips = started(stripUpload(renderer, texture, platform));
  assert.notEqual(fresh, stale);
  assert.equal(stale.next(), true);
  renderer.state.bindTexture(GL.TEXTURE_2D, target, GL.TEXTURE0);
  assert.deepEqual(gl.writes, [
    { from: 0, rows: 512, skipRows: 0 },
    { from: 0, rows: 2048, skipRows: 0 },
  ]);
});

void test('a strip is written with the flip and alpha the texture asks for, whatever an earlier upload left, and those are put back after', (): void => {
  const bitmap: ImageBitmap = bitmapOf(2048, 2048);
  const { renderer, gl, platform, store } = bench(bitmap);
  renderer.state.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL, true);
  renderer.state.pixelStorei(GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const texture: Texture = loaded(bitmap);
  texture.premultiplyAlpha = false;
  started(stripUpload(renderer, texture, platform)).next();
  assert.deepEqual(gl.unpacked, [[false, false]]);
  assert.equal(store.get(GL.UNPACK_FLIP_Y_WEBGL), true);
  assert.equal(store.get(GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL), true);
});

void test('a joined texture keeps the remaining rows when the original changes or is disposed', (): void => {
  for (const dispose of [true, false]) {
    const bitmap: ImageBitmap = bitmapOf(2048, 2048);
    const { renderer, gl, target, platform } = bench(bitmap);
    const first: Texture = loaded(bitmap);
    const strips: TextureStrips = started(stripUpload(renderer, first, platform));
    strips.next();
    const twin: Texture = first.clone();
    twin.needsUpdate = true;
    assert.equal(stripUpload(renderer, twin, platform), strips);
    if (dispose) first.dispose();
    else first.needsUpdate = true;
    assert.equal(strips.next(), false);
    renderer.state.bindTexture(GL.TEXTURE_2D, target);
    assert.deepEqual(gl.writes.at(-1), { from: 1024, rows: 1024, skipRows: 1024 });
    assert.equal(strips.next(), true);
    assert.equal(gl.mipmaps.length, 1);
  }
});
