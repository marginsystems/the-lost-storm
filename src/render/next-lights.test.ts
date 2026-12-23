import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Light } from 'three';
import { DirectionalLight, Group, PointLight, Scene, SpotLight } from 'three';
import { lightsOfNextArea, shownLights } from './next-lights.ts';
import { lightingOf } from './warm-up.ts';

interface Place {
  readonly scene: Scene;
  readonly area: Group;
}

function place(own: readonly Light[]): Place {
  const scene: Scene = new Scene();
  const markers: Group = new Group();
  const area: Group = new Group();
  markers.add(new PointLight(), new PointLight());
  area.add(...own);
  scene.add(new DirectionalLight(), markers, area);
  return { scene, area };
}

void test('the opening has lights of its own, and leaving it out gives exactly the lights of an ordinary area', (): void => {
  const opening: Place = place([new SpotLight(), new SpotLight(), new DirectionalLight(), new PointLight()]);
  const hall: Place = place([new PointLight(), new PointLight(), new PointLight()]);
  const next: string = lightingOf(opening.scene, lightsOfNextArea(opening.scene, opening.area, 3));
  assert.equal(next, lightingOf(hall.scene, shownLights(hall.scene)));
  assert.notEqual(next, lightingOf(opening.scene, shownLights(opening.scene)));
});

void test('between two ordinary areas the lights stay the same', (): void => {
  const hall: Place = place([new PointLight(), new PointLight()]);
  assert.equal(lightingOf(hall.scene, lightsOfNextArea(hall.scene, hall.area, 2)), lightingOf(hall.scene, shownLights(hall.scene)));
});

void test('a hidden light, or one under a hidden parent, is not counted', (): void => {
  const { scene, area }: Place = place([new PointLight(), new PointLight()]);
  const dark: PointLight = new PointLight();
  dark.visible = false;
  scene.add(dark);
  assert.equal(shownLights(scene).length, 5);
  area.visible = false;
  assert.equal(shownLights(scene).length, 3);
});
