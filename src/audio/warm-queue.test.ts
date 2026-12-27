import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssetManifest } from './manifest.ts';
import type { AssetWarmer, WarmQueue } from './warm-queue.ts';
import { createAssetWarmer, createWarmQueue } from './warm-queue.ts';

interface Pending {
  readonly path: string;
  readonly done: () => void;
}

interface Harness {
  readonly queue: WarmQueue;
  readonly started: string[];
  readonly pending: Pending[];
  full: boolean;
}

function harness(lanes: number): Harness {
  const started: string[] = [];
  const pending: Pending[] = [];
  const state: { full: boolean } = { full: false };
  const queue: WarmQueue = createWarmQueue({
    lanes,
    full: (): boolean => state.full,
    load: (path: string): Promise<void> =>
      new Promise<void>((resolve: () => void): void => {
        started.push(path);
        pending.push({ path, done: resolve });
      }),
  });
  return {
    queue,
    started,
    pending,
    get full(): boolean {
      return state.full;
    },
    set full(value: boolean) {
      state.full = value;
    },
  };
}

async function finishOne(run: Harness): Promise<void> {
  const next: Pending | undefined = run.pending.shift();
  assert.ok(next !== undefined, 'a load is in flight');
  next.done();
  await Promise.resolve();
  await Promise.resolve();
}

void test('the general warm-up loads in order on the given number of lanes', async (): Promise<void> => {
  const run: Harness = harness(2);
  run.queue.main(['a', 'b', 'c']);
  assert.deepEqual(run.started, ['a', 'b']);
  await finishOne(run);
  assert.deepEqual(run.started, ['a', 'b', 'c']);
});

void test('sounds asked for first jump ahead of the general warm-up', async (): Promise<void> => {
  const run: Harness = harness(1);
  run.queue.main(['a', 'b', 'c']);
  run.queue.first(['fire_1', 'fire_2']);
  assert.deepEqual(run.started, ['a']);
  await finishOne(run);
  await finishOne(run);
  await finishOne(run);
  assert.deepEqual(run.started, ['a', 'fire_1', 'fire_2', 'b']);
});

void test('a full cache stops the general warm-up but never the sounds asked for first', async (): Promise<void> => {
  const run: Harness = harness(2);
  run.full = true;
  run.queue.main(['a', 'b']);
  assert.deepEqual(run.started, []);
  assert.equal(run.queue.running, 0);
  run.queue.first(['fire_1']);
  assert.deepEqual(run.started, ['fire_1']);
  await finishOne(run);
  assert.equal(run.queue.running, 0);
});

void test('asking again after the warm-up went idle starts a lane again', async (): Promise<void> => {
  const run: Harness = harness(2);
  run.queue.main(['a']);
  await finishOne(run);
  assert.equal(run.queue.running, 0);
  run.queue.first(['fire_1']);
  assert.deepEqual(run.started, ['a', 'fire_1']);
});

void test('a failed load does not stop the lane', async (): Promise<void> => {
  const started: string[] = [];
  const queue: WarmQueue = createWarmQueue({
    lanes: 1,
    full: (): boolean => false,
    load: (path: string): Promise<void> => {
      started.push(path);
      return Promise.reject(new Error('offline'));
    },
  });
  queue.main(['a', 'b']);
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(started, ['a', 'b']);
  assert.equal(queue.running, 0);
});

const MANIFEST: AssetManifest = {
  sfx: new Map<string, readonly string[]>([['bone_hit', ['bone_1.ogg', 'bone_2.ogg']], ['fire_ignite', ['fire_1.ogg']]]),
  voice: new Map<string, string>([['guide_hello', 'guide_hello.ogg'], ['seeker_early', 'seeker_early.mp3'], ['seeker_doors', 'seeker_doors.mp3']]),
  clips: new Map<string, string>(),
  models: new Map<string, string>(),
};

void test('sounds asked for before the manifest arrives load first and only the paths of decoded voices are queued for measurement', async (): Promise<void> => {
  const started: string[] = [];
  const measured: string[] = [];
  let manifest: AssetManifest | null = null;
  const warmer: AssetWarmer = createAssetWarmer<number>({
    lanes: 1,
    full: (): boolean => false,
    manifest: (): AssetManifest | null => manifest,
    load: (path: string): Promise<number | null> => {
      started.push(path);
      return Promise.resolve(path.length);
    },
    voiceLoaded: (path: string): void => {
      measured.push(path);
    },
  });
  warmer.warm(['bone_hit'], ['guide_hello']);
  warmer.first(['fire_ignite']);
  assert.deepEqual(started, []);
  manifest = MANIFEST;
  warmer.start();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(started, ['fire_1.ogg', 'guide_hello.ogg', 'bone_1.ogg', 'bone_2.ogg']);
  assert.deepEqual(measured, ['guide_hello.ogg']);
});

void test('voicesFirst resolves through manifest.voice, bypasses the started guard and measures every loaded voice', async (): Promise<void> => {
  const started: string[] = [];
  const measured: string[] = [];
  let manifest: AssetManifest | null = null;
  const warmer: AssetWarmer = createAssetWarmer<string>({
    lanes: 1,
    full: (): boolean => false,
    manifest: (): AssetManifest | null => manifest,
    load: (path: string): Promise<string | null> => {
      started.push(path);
      return Promise.resolve(path);
    },
    voiceLoaded: (item: string): void => {
      measured.push(item);
    },
  });
  warmer.warm(['bone_hit'], ['guide_hello']);
  warmer.voicesFirst(['seeker_early']);
  manifest = MANIFEST;
  warmer.start();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(started[0], 'seeker_early.mp3');
  assert.ok(measured.includes('seeker_early.mp3'));
  assert.ok(measured.includes('guide_hello.ogg'));

  warmer.voicesFirst(['seeker_doors']);
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(started.includes('seeker_doors.mp3'));
  assert.ok(measured.includes('seeker_doors.mp3'));
});

void test('a paused warmer retries the interrupted path before continuing its queue on resume', async (): Promise<void> => {
  let ready: boolean = false;
  const paths: string[] = [];
  const warmer: AssetWarmer = createAssetWarmer<string>({
    lanes: 1,
    ready: (): boolean => ready,
    full: (): boolean => false,
    manifest: (): AssetManifest => MANIFEST,
    load: (path: string): Promise<string | null> => {
      paths.push(path);
      if (paths.length === 1) ready = false;
      return Promise.resolve(ready ? path : null);
    },
    voiceLoaded: (): void => undefined,
  });
  warmer.warm(['bone_hit'], []);
  assert.deepEqual(paths, []);
  ready = true;
  warmer.start();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(paths, ['bone_1.ogg']);
  ready = true;
  warmer.start();
  warmer.start();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(paths, ['bone_1.ogg', 'bone_1.ogg', 'bone_2.ogg']);
});

void test('an interrupted urgent path resumes even before a main list exists', async (): Promise<void> => {
  let ready: boolean = true;
  const paths: string[] = [];
  const warmer = createAssetWarmer<string>({
    lanes: 2,
    ready: (): boolean => ready,
    full: (): boolean => false,
    manifest: (): AssetManifest => MANIFEST,
    load: (path: string): Promise<string | null> => {
      paths.push(path);
      ready = paths.length > 1;
      return Promise.resolve(ready ? path : null);
    },
    voiceLoaded: (): void => undefined,
  });
  warmer.first(['fire_ignite']);
  await Promise.resolve();
  await Promise.resolve();
  ready = true;
  warmer.start();
  assert.deepEqual(paths, ['fire_1.ogg', 'fire_1.ogg']);
});
