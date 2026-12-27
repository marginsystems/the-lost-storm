import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { zoneOf } from '../../test/support.ts';
import { PRESETS, type GraphicsPreset } from '../settings/settings.ts';
import type { FramePacer } from './paced-work.ts';
import { createShadersAhead, type AheadPace, type AheadStage, type RaisedArea, type ShadersAhead } from './shaders-ahead.ts';
import { warmUpWithin } from './warm-up.ts';

void test('the crossing compiles ahead and zone warm uploads and draws the Hall and its actors after the shore leaves', async (): Promise<void> => {
  const map: Texture = new Texture();
  map.image = { width: 512, height: 512 };
  map.needsUpdate = true;
  const wall: Mesh = new Mesh(undefined, new MeshStandardMaterial({ map }));
  const guard: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const raised: RaisedArea = { zone: zoneOf(loadContent(), 'hall_of_time'), group: new Group().add(wall) };
  const built: Object3D[] = [];
  const shore: Group = new Group().add(new Mesh());
  const uploads: Texture[] = [];
  const draws: Set<Object3D> = new Set<Object3D>();
  const stage: AheadStage = {
    scene: new Scene().add(shore),
    camera: new PerspectiveCamera(),
    compileAsync(target: Object3D): Promise<Object3D> {
      built.push(...target.children.filter((child: Object3D): boolean => child instanceof Mesh));
      return Promise.resolve(target);
    },
    drawOnce(target: Object3D): void {
      for (const child of target.children) if (child instanceof Mesh) draws.add(child);
    },
    initTexture(texture: Texture): void {
      uploads.push(texture);
    },
    strips: (): null => null,
  };
  const ahead: ShadersAhead = createShadersAhead({
    stage,
    zones: { view: { group: shore }, raiseNext: (): Promise<RaisedArea> => Promise.resolve(raised) },
    standIns: (): Promise<readonly Object3D[]> => Promise.resolve([guard]),
    loot: { aheadStandIns: (): Object3D[] => [] },
    settings: { preset: (): GraphicsPreset => PRESETS.high },
  });
  const pacer: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
  const pace: AheadPace = { build: pacer, draw: pacer, links: 1, deferToZoneWarm: true, uploads: { pacer, bytesPerFrame: 1024 * 1024 } };
  assert.equal(await ahead.nextArea(pace, (): boolean => false), raised.zone);
  await ahead.standIns(raised.zone, pace);
  await ahead.drawn();
  assert.deepEqual(built, [wall, guard]);
  assert.equal(ahead.whole(), true);
  assert.equal(draws.size, 0);
  assert.equal(uploads.length, 0);
  stage.scene.remove(shore).add(raised.group);
  await warmUpWithin(stage, stage.scene, stage.camera, [guard], { after: (): (() => void) => (): void => undefined }, 1, Promise.resolve(), pacer);
  assert.deepEqual(uploads, [map]);
  assert.deepEqual(draws, new Set([wall, guard]));
});
