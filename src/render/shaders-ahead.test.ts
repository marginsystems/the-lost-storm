import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, ShaderMaterial, SpotLight } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { Gate } from '../../test/next-area-support.ts';
import { gate } from '../../test/next-area-support.ts';
import { zoneOf } from '../../test/support.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import { PRESETS } from '../settings/settings.ts';
import { layOnGround } from './ground-decal.ts';
import type { FramePacer } from './paced-work.ts';
import type { AheadPace, AheadStage, RaisedArea, ShadersAhead } from './shaders-ahead.ts';
import { carriedOver, createShadersAhead } from './shaders-ahead.ts';
import { zoneLamps } from './zone-light-slots.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
const PACE: AheadPace = { build: PACER, draw: PACER, links: 1 };
const HALL: ZoneDef = zoneOf(loadContent(), 'hall_of_time');
const free = (): boolean => false;

interface Bench {
  readonly ahead: ShadersAhead;
  readonly area: Group;
  readonly hero: Mesh;
  readonly mask: Mesh;
  readonly built: Object3D[];
  readonly drawn: Object3D[];
  readonly wall: Mesh;
  readonly guard: Mesh;
  readonly leave: () => void;
}

function meshesOf(target: Object3D): Object3D[] {
  return target.children.filter((child: Object3D): boolean => child instanceof Mesh);
}

function bench(fails: () => boolean = free): Bench {
  const scene: Scene = new Scene();
  const area: Group = new Group();
  const hero: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const mask: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  area.add(new Mesh(undefined, new MeshStandardMaterial()));
  scene.add(hero, area);
  const built: Object3D[] = [];
  const drawn: Object3D[] = [];
  const wall: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const guard: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const next: Group = new Group();
  next.add(wall);
  const zones: { view: { group: Group }; raiseNext: () => Promise<RaisedArea> } = { view: { group: area }, raiseNext: (): Promise<RaisedArea> => Promise.resolve({ zone: HALL, group: next }) };
  const stage: AheadStage = {
    scene,
    camera: new PerspectiveCamera(),
    compileAsync(target: Object3D): Promise<Object3D> {
      built.push(...meshesOf(target));
      return Promise.resolve(target);
    },
    drawOnce(target: Object3D): void {
      if (fails()) throw new Error('context lost');
      drawn.push(...meshesOf(target));
    },
    initTexture(): void {},
    strips: (): null => null,
  };
  const ahead: ShadersAhead = createShadersAhead({ stage, zones, standIns: (): Promise<readonly Object3D[]> => Promise.resolve([guard]), loot: { aheadStandIns: (): Object3D[] => [mask] }, settings: { preset: (): GraphicsPreset => PRESETS.high } });
  const leave = (): void => {
    zones.view = { group: new Group() };
  };
  return { ahead, area, hero, mask, built, drawn, wall, guard, leave };
}

void test('what goes along to the next area is everything lit outside this one and the unlit effects out of sight; one on screen keeps the shader it has', (): void => {
  const scene: Scene = new Scene();
  const area: Group = new Group();
  const wall: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  area.add(wall);
  const hero: Group = new Group();
  const coat: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const halo: Mesh = new Mesh(undefined, new MeshBasicMaterial());
  const glint: Mesh = new Mesh(undefined, new ShaderMaterial());
  glint.visible = false;
  hero.add(coat, halo, glint);
  const mist: Mesh = new Mesh(undefined, new ShaderMaterial());
  const litMist: Mesh = new Mesh(undefined, new ShaderMaterial({ lights: true }));
  scene.add(area, hero, mist, litMist);
  assert.deepEqual(carriedOver(scene, area), [coat, glint, litMist]);
});

void test('in the opening, whose lights are its own, the hero is built ahead for the next area', async (): Promise<void> => {
  const { ahead, area, hero, built } = bench();
  area.add(new SpotLight(), new SpotLight());
  await ahead.carried(PACE);
  assert.deepEqual(built, [hero]);
});

void test('between areas with the same lights the hero has nothing to build, and the items that can drop still do', async (): Promise<void> => {
  const { ahead, area, mask, built } = bench();
  area.add(...Array.from({ length: zoneLamps(PRESETS.high.lights) }, (): PointLight => new PointLight()));
  await ahead.carried(PACE);
  assert.deepEqual(built, []);
  await ahead.drops(PACE);
  assert.deepEqual(built, [mask]);
});

void test('an area raised ahead is built and drawn once out of sight, with whoever stands in it and what the hero brings', async (): Promise<void> => {
  const { ahead, area, hero, mask, wall, guard, built, drawn } = bench();
  area.add(new SpotLight(), new SpotLight());
  assert.equal(await ahead.nextArea(PACE, free), HALL);
  await ahead.standIns(HALL, PACE);
  await ahead.carried(PACE);
  await ahead.drops(PACE);
  await ahead.drawn();
  assert.deepEqual(built, [wall, guard, hero, mask]);
  assert.deepEqual(drawn, [wall, guard, hero, mask]);
});

void test('an area that could not be drawn is not whole, until it is raised and drawn again', async (): Promise<void> => {
  let lost: boolean = true;
  const { ahead, wall, drawn } = bench((): boolean => lost);
  await ahead.nextArea(PACE, free);
  await ahead.drawn();
  assert.equal(ahead.whole(), false);
  lost = false;
  await ahead.nextArea(PACE, free);
  await ahead.drawn();
  assert.equal(ahead.whole(), true);
  assert.deepEqual(drawn, [wall]);
});

void test('marks that lie on the ground are drawn by a pass of their own and are not built for the lights of the next area', async (): Promise<void> => {
  const { ahead, area, hero, mask, built } = bench();
  area.add(new SpotLight(), new SpotLight());
  layOnGround(hero);
  await ahead.carried(PACE);
  assert.deepEqual(built, []);
  await ahead.drops(PACE);
  assert.deepEqual(built, [mask]);
});

void test('with no area raised ahead the hero and the drops are built but never drawn', async (): Promise<void> => {
  const { ahead, area, hero, mask, built, drawn } = bench();
  area.add(new SpotLight(), new SpotLight());
  await ahead.carried(PACE);
  await ahead.drops(PACE);
  await ahead.drawn();
  assert.deepEqual(built, [hero, mask]);
  assert.deepEqual(drawn, []);
});

void test('drawing waits for its own pace while building goes on, and stops once the hero is through the door', async (): Promise<void> => {
  const { ahead, area, wall, built, drawn, leave } = bench();
  area.add(new SpotLight(), new SpotLight());
  const { promise: still, open: rest }: Gate = gate();
  await ahead.nextArea({ build: PACER, draw: { now: (): number => 0, next: (): Promise<void> => still }, links: 1 }, free);
  assert.deepEqual(built, [wall]);
  assert.deepEqual(drawn, []);
  leave();
  rest();
  await ahead.drawn();
  assert.deepEqual(drawn, []);
});
