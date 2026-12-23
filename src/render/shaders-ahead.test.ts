import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, ShaderMaterial, SpotLight } from 'three';
import type { GraphicsPreset } from '../settings/settings.ts';
import { PRESETS } from '../settings/settings.ts';
import type { FramePacer } from './paced-work.ts';
import type { AheadStage, ShadersAhead } from './shaders-ahead.ts';
import { carriedOver, createShadersAhead } from './shaders-ahead.ts';
import { zoneLamps } from './zone-light-slots.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

interface Bench {
  readonly ahead: ShadersAhead;
  readonly area: Group;
  readonly hero: Mesh;
  readonly mask: Mesh;
  readonly built: Object3D[];
}

function bench(): Bench {
  const scene: Scene = new Scene();
  const area: Group = new Group();
  const hero: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const mask: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  area.add(new Mesh(undefined, new MeshStandardMaterial()));
  scene.add(hero, area);
  const built: Object3D[] = [];
  const stage: AheadStage = {
    scene,
    camera: new PerspectiveCamera(),
    compileAsync(target: Object3D): Promise<Object3D> {
      built.push(...target.children.filter((child: Object3D): boolean => child instanceof Mesh));
      return Promise.resolve(target);
    },
    drawOnce(): void {},
    initTexture(): void {},
    strips: (): null => null,
  };
  const ahead: ShadersAhead = createShadersAhead({ stage, zones: { view: { group: area } }, loot: { aheadStandIns: (): Object3D[] => [mask] }, settings: { preset: (): GraphicsPreset => PRESETS.high } });
  return { ahead, area, hero, mask, built };
}

void test('what goes along to the next area is everything lit outside this one; an unlit effect keeps the shader it has', (): void => {
  const scene: Scene = new Scene();
  const area: Group = new Group();
  const wall: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  area.add(wall);
  const hero: Group = new Group();
  const coat: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const halo: Mesh = new Mesh(undefined, new MeshBasicMaterial());
  hero.add(coat, halo);
  const mist: Mesh = new Mesh(undefined, new ShaderMaterial());
  const litMist: Mesh = new Mesh(undefined, new ShaderMaterial({ lights: true }));
  scene.add(area, hero, mist, litMist);
  assert.deepEqual(carriedOver(scene, area), [coat, litMist]);
});

void test('in the opening, whose lights are its own, the hero is built ahead for the next area', async (): Promise<void> => {
  const { ahead, area, hero, built } = bench();
  area.add(new SpotLight(), new SpotLight());
  await ahead.carried(PACER);
  assert.deepEqual(built, [hero]);
});

void test('between areas with the same lights the hero has nothing to build, and the items that can drop still do', async (): Promise<void> => {
  const { ahead, area, mask, built } = bench();
  area.add(...Array.from({ length: zoneLamps(PRESETS.high.lights) }, (): PointLight => new PointLight()));
  await ahead.carried(PACER);
  assert.deepEqual(built, []);
  await ahead.drops(PACER);
  assert.deepEqual(built, [mask]);
});
