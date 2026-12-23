import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { rig } from '../../sim/content/parse-rigs.ts';
import type { RigDef, RigPrivateBody } from '../../sim/content/types.ts';
import { parseManifest } from '../audio/manifest.ts';
import type { AssetManifest } from '../audio/manifest.ts';
import type { PrivateBodyFiles } from './private-bodies.ts';
import { loadPrivateBody, privateClipIds, privateRigDef } from './private-bodies.ts';
import type { LoadedClipFile, PrivateAssets } from './private-clips.ts';
import { PRIVATE_CLIPS } from './private-clips.ts';
import { must } from '../../test/support.ts';

const BASE: string = 'https://assets.example/storm/';
const BODY_PATH: string = 'build/models/monsters/brute.glb';

function brute(body: unknown): RigDef {
  return rig(
    {
      id: 'brute',
      url: 'models/characters/man.glb',
      clipFolder: 'models/animations/universal',
      scale: 1.2,
      yawOffsetDegrees: 0,
      height: 1.85,
      rootMotionBone: null,
      gaits: [{ clip: 'Walk_Loop', groundSpeed: 1.1 }],
      clips: { idle: 'Zombie_Idle_Loop', run: 'Walk_Loop', hit: ['Hit_Head'], death: ['Death_Collapse'], actions: { slam: { clip: 'Sword_Slam', impactFraction: 0.25 }, throw: { clip: 'Throw', impactFraction: 0.28 } } },
      sockets: { hand_r: { bone: 'hand_r', position: [0, 0, 0], rotationDegrees: [0, 90, 0], scale: 1 } },
      hiddenNodes: [],
      bodyParts: {},
      ...(body === undefined ? {} : { private: body }),
    },
    'rig',
  );
}

const FULL: unknown = {
  model: 'brute',
  kneels: true,
  height: 2.1,
  gaits: [{ clip: 'mixamo_monster_brute_walk', groundSpeed: 1.2 }],
  clips: { idle: 'mixamo_monster_brute_idle', death: ['mixamo_monster_brute_death', 'mixamo_monster_brute_fall'], rise: 'mixamo_monster_wake_rise', actions: { slam: { clip: 'mixamo_monster_brute_slam', impactFraction: 0.42 } } },
};

function onlyFall(clip: string): boolean {
  return clip === 'mixamo_monster_brute_fall';
}

function bodyOf(def: RigDef): RigPrivateBody {
  return must(def.private, 'private');
}

function clipFile(name: string): LoadedClipFile {
  return { animations: [new AnimationClip(name, 1.5, [])], scene: new Group() };
}

function assetsWith(manifest: unknown, files: ReadonlyMap<string, LoadedClipFile | 'hang'>, asked: string[]): PrivateAssets {
  const parsed: AssetManifest = must(parseManifest(manifest), 'manifest');
  return {
    base: BASE,
    manifest: parsed,
    deps: {
      base: BASE,
      fetchJson: (): Promise<unknown> => Promise.resolve(manifest),
      loadFile: (url: string): Promise<LoadedClipFile> => {
        asked.push(url);
        const file: LoadedClipFile | 'hang' | undefined = files.get(url);
        if (file === 'hang') return new Promise<LoadedClipFile>((): void => undefined);
        return file === undefined ? Promise.reject(new Error('404')) : Promise.resolve(file);
      },
    },
  };
}

const CLIP_IDS: readonly string[] = ['mixamo_monster_brute_idle', 'mixamo_monster_brute_death', 'mixamo_monster_brute_fall', 'mixamo_monster_wake_rise', 'mixamo_monster_brute_walk', 'mixamo_monster_brute_slam'];

function manifestOf(clips: readonly string[]): unknown {
  return { sfx: {}, models: { brute: BODY_PATH }, clips: Object.fromEntries(clips.map((id: string): [string, string] => [id, `build/clips/${id}.glb`])) };
}

function filesOf(clips: readonly string[]): Map<string, LoadedClipFile | 'hang'> {
  const files: Map<string, LoadedClipFile | 'hang'> = new Map<string, LoadedClipFile | 'hang'>([[`${BASE}${BODY_PATH}`, { animations: [], scene: new Group() }]]);
  for (const id of clips) files.set(`${BASE}build/clips/${id}.glb`, clipFile('mixamo.com'));
  return files;
}

void test('the clips a private body asks for are every slot it names, each once', (): void => {
  assert.deepEqual(new Set(privateClipIds(bodyOf(brute(FULL)))), new Set(CLIP_IDS));
  assert.deepEqual(privateClipIds(bodyOf(brute({ model: 'brute' }))), []);
});

void test('with every private clip present the body takes its size and the slots it names, and keeps the public clip for every other slot', (): void => {
  const def: RigDef = brute(FULL);
  const resolved: RigDef = privateRigDef(def, bodyOf(def), BODY_PATH, (): boolean => true);
  assert.equal(resolved.url, BODY_PATH);
  assert.equal(resolved.height, 2.1);
  assert.equal(resolved.scale, 1.2);
  assert.equal(resolved.clips.idle, 'mixamo_monster_brute_idle');
  assert.equal(resolved.clips.run, 'Walk_Loop');
  assert.deepEqual(resolved.clips.hit, ['Hit_Head']);
  assert.deepEqual(resolved.clips.death, ['mixamo_monster_brute_death', 'mixamo_monster_brute_fall']);
  assert.equal(resolved.clips.rise, 'mixamo_monster_wake_rise');
  assert.equal(resolved.kneels, true);
  assert.deepEqual(resolved.clips.actions['slam'], { clip: 'mixamo_monster_brute_slam', impactFraction: 0.42, private: null });
  assert.deepEqual(resolved.clips.actions['throw'], def.clips.actions['throw']);
  assert.deepEqual(resolved.gaits.map((gait): string => gait.clip), ['mixamo_monster_brute_walk']);
  assert.deepEqual(resolved.sockets, def.sockets);
  assert.equal(resolved.frame, def.frame);
});

void test('a slot whose private clip is missing plays the public clip, and gaits stay public unless every private gait is there', (): void => {
  const def: RigDef = brute(FULL);
  const resolved: RigDef = privateRigDef(def, bodyOf(def), BODY_PATH, onlyFall);
  assert.equal(resolved.clips.idle, 'Zombie_Idle_Loop');
  assert.deepEqual(resolved.clips.death, ['mixamo_monster_brute_fall']);
  assert.equal(resolved.clips.rise, null);
  assert.equal(resolved.kneels, false);
  assert.deepEqual(resolved.clips.actions['slam'], def.clips.actions['slam']);
  assert.deepEqual(resolved.gaits, def.gaits);
});

void test('without assets, a body block or a manifest model there is no private body and nothing is fetched', async (): Promise<void> => {
  const asked: string[] = [];
  assert.equal(await loadPrivateBody(null, brute(FULL)), null);
  assert.equal(await loadPrivateBody(assetsWith(manifestOf(CLIP_IDS), filesOf(CLIP_IDS), asked), brute(undefined)), null);
  assert.equal(await loadPrivateBody(assetsWith({ sfx: {}, clips: {} }, filesOf(CLIP_IDS), asked), brute(FULL)), null);
  assert.deepEqual(asked, []);
});

void test('a private body loads its model and named clips from under the base, each clip renamed to its manifest key', async (): Promise<void> => {
  const asked: string[] = [];
  const found: PrivateBodyFiles = must(await loadPrivateBody(assetsWith(manifestOf(CLIP_IDS), filesOf(CLIP_IDS), asked), brute(FULL)), 'body');
  assert.equal(found.def.clips.idle, 'mixamo_monster_brute_idle');
  assert.deepEqual(new Set(found.clips.map((clip): string => clip.clip.name)), new Set(CLIP_IDS));
  assert.ok(asked.includes(`${BASE}${BODY_PATH}`));
  assert.equal(asked.length, CLIP_IDS.length + 1);
});

void test('a body that fails to load gives no private body, and a clip that fails only drops its slot', async (): Promise<void> => {
  const noBody: Map<string, LoadedClipFile | 'hang'> = filesOf(CLIP_IDS);
  noBody.delete(`${BASE}${BODY_PATH}`);
  assert.equal(await loadPrivateBody(assetsWith(manifestOf(CLIP_IDS), noBody, []), brute(FULL)), null);
  const noIdle: Map<string, LoadedClipFile | 'hang'> = filesOf(CLIP_IDS);
  noIdle.delete(`${BASE}build/clips/mixamo_monster_brute_idle.glb`);
  const found: PrivateBodyFiles = must(await loadPrivateBody(assetsWith(manifestOf(CLIP_IDS), noIdle, []), brute(FULL)), 'body');
  assert.equal(found.def.clips.idle, 'Zombie_Idle_Loop');
  assert.equal(found.def.clips.actions['slam']?.clip, 'mixamo_monster_brute_slam');
});

void test('two rigs on one body share its download', async (): Promise<void> => {
  const asked: string[] = [];
  const assets: PrivateAssets = assetsWith(manifestOf(CLIP_IDS), filesOf(CLIP_IDS), asked);
  await Promise.all([loadPrivateBody(assets, brute(FULL)), loadPrivateBody(assets, brute(FULL))]);
  assert.equal(asked.filter((url: string): boolean => url === `${BASE}${BODY_PATH}`).length, 1);
});

void test('a body that never answers gives up after the clip time limit and leaves the public rig', async (): Promise<void> => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const hung: Map<string, LoadedClipFile | 'hang'> = filesOf(CLIP_IDS);
    hung.set(`${BASE}${BODY_PATH}`, 'hang');
    const loading: Promise<PrivateBodyFiles | null> = loadPrivateBody(assetsWith(manifestOf(CLIP_IDS), hung, []), brute(FULL));
    await Promise.resolve();
    mock.timers.tick(PRIVATE_CLIPS.clipTimeoutMs);
    assert.equal(await loading, null);
  } finally {
    mock.timers.reset();
  }
});
