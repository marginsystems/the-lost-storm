import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Object3D } from 'three';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three';
import type { TextureStrips } from '../three-kit/strip-upload.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { resetWarmupCaches, uploadPaced, warmUp } from './warm-up.ts';

const STRIPS: number = 4;

interface Bench {
  readonly compiler: ShaderCompiler;
  readonly log: string[];
}

const running: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

function pausedOnce(paused: () => boolean): FramePacer {
  return { now: (): number => 0, next: (): Promise<void> => (paused() ? new Promise<void>((): void => undefined) : Promise.resolve()) };
}

function turns(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

function picture(name: string): Texture {
  const texture: Texture = new Texture();
  texture.name = name;
  texture.image = { width: 2048, height: 2048 };
  texture.needsUpdate = true;
  return texture;
}

function sceneOf(map: Texture): Scene {
  const scene: Scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map })));
  return scene;
}

function bench(): Bench {
  const log: string[] = [];
  const stripsOf = (texture: Texture): TextureStrips => {
    let left: number = STRIPS;
    return {
      next(): boolean {
        if (left === 0) return true;
        left -= 1;
        log.push(texture.name);
        return left === 0;
      },
      finish: (): void => assert.fail('drawn before its strips were written'),
    };
  };
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (): void => void log.push('draw'),
    initTexture: (): void => undefined,
    strips: stripsOf,
  };
  return { compiler, log };
}

function written(name: string): string[] {
  return [...Array.from({ length: STRIPS }, (): string => name), 'draw'];
}

void test('a warm-up does not wait for a paused upload of a picture it never draws', async (): Promise<void> => {
  const { compiler, log } = bench();
  void uploadPaced(compiler, [picture('background')], new WeakMap<Texture, number>(), pausedOnce((): boolean => true));
  void warmUp(compiler, sceneOf(picture('hero')), new PerspectiveCamera(), [], null, running);
  await turns();
  assert.deepEqual(log, written('hero'));
});

void test('a warm-up finishes a picture it draws when the warm-up that started it is paused', async (): Promise<void> => {
  const { compiler, log } = bench();
  const shared: Texture = picture('shared');
  void warmUp(compiler, sceneOf(shared), new PerspectiveCamera(), [], null, pausedOnce((): boolean => log.includes('shared')));
  await turns();
  assert.deepEqual(log, ['shared']);
  void warmUp(compiler, sceneOf(shared), new PerspectiveCamera(), [], null, running);
  await turns();
  assert.deepEqual(log, written('shared'));
});

void test('a stage cache reset between strips leaves an independent upload able to finish', async (): Promise<void> => {
  const { compiler, log } = bench();
  const other: Texture = picture('lobby');
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      if (log.length === 1) resetWarmupCaches();
      return Promise.resolve();
    },
  };
  await uploadPaced(compiler, [other], new WeakMap<Texture, number>(), pacer);
  assert.deepEqual(log, Array.from({ length: STRIPS }, (): string => 'lobby'));
});
