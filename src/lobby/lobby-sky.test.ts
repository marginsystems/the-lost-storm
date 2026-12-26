import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, RepeatWrapping, Texture } from 'three';
import { STORM_SKY } from '../title-gate/panorama.ts';
import { createLobbySky, type LobbySky } from './lobby-sky.ts';

void test('the courtyard shares the gate panorama and follows the live lens through the reveal', async (): Promise<void> => {
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const photo: Texture = new Texture();
  const sky: LobbySky = createLobbySky(new Texture(), camera, (url: string): Promise<Texture> => {
    assert.equal(url, STORM_SKY.url);
    return Promise.resolve(photo);
  });
  const ready: Promise<void> = sky.prepare();
  assert.equal(sky.prepare(), ready);
  await ready;
  camera.setViewOffset(1920, 1080, -310, 0, 1920, 1080);
  camera.updateProjectionMatrix();
  const uniforms = sky.material.uniforms;
  assert.equal(uniforms['uViewToWorld']?.value, camera.matrixWorld);
  assert.equal(uniforms['uClipToView']?.value, camera.projectionMatrixInverse);
  assert.equal(uniforms['tSky']?.value, photo);
  assert.equal(photo.wrapS, RepeatWrapping);
  assert.equal(photo.anisotropy, 16);
  sky.release();
  assert.equal(uniforms['tSky'].value, null);
});

void test('a photo that finishes decoding after leaving is released and cannot replace a new sky', async (): Promise<void> => {
  const first: Texture = new Texture();
  const second: Texture = new Texture();
  let disposed: boolean = false;
  first.addEventListener('dispose', (): void => { disposed = true; });
  const queued: Texture[] = [first, second];
  const sky: LobbySky = createLobbySky(new Texture(), new PerspectiveCamera(), (): Promise<Texture | null> => Promise.resolve(queued.shift() ?? null));
  const old: Promise<void> = sky.prepare();
  sky.release();
  await Promise.all([old, sky.prepare()]);
  assert.ok(disposed);
  assert.equal(sky.material.uniforms['tSky']?.value, second);
  sky.release();
});
