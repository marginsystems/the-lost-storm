import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Mesh, type Object3D, PerspectiveCamera, Points, Scene } from 'three';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { createBodyShadow } from './body-shadow.ts';
import { contactShadow, contactShadows } from './contact-shadow.ts';
import { createParticles } from './particles.ts';
import { createRain, createRainShared } from './rain.ts';
import { createRainGround } from './rain-ground.ts';
import { createRainMirror, RAIN_MIRROR, type RainMirror } from './rain-mirror.ts';
import { createRestShadows } from './rest-shadows.ts';

function drawnIn(scene: Scene): readonly Object3D[] {
  const found: Object3D[] = [];
  scene.traverse((object: Object3D): void => {
    if (object instanceof Mesh || object instanceof Points) found.push(object);
  });
  return found;
}

void test('what a puddle cannot show stays out of its reflection and in the picture', (): void => {
  const scene: Scene = new Scene();
  const { rain: budget } = QUALITY_TIERS.desktop;
  const shared = createRainShared();
  const rain = createRain(scene, budget, shared, (): number => 0.5);
  createRainGround(scene, budget, shared, rain.mid, rain.midSeeds, (): number => 0.5);
  createParticles(scene, (): number => 0.5);
  scene.add(contactShadows(3));
  createBodyShadow(new Group()).follow(scene, 0, 1);
  createRestShadows([{ bone: new Bone(), radius: 0.2 }]).place(scene, 0, 1, 1);
  const eye: PerspectiveCamera = new PerspectiveCamera(40, 1.8, 1, 200);
  eye.position.set(10, 14, 12);
  eye.lookAt(0, 0, 0);
  eye.layers.enable(RAIN_MIRROR.unreflectedLayer);
  const mirror: RainMirror = createRainMirror(0);
  assert.ok(mirror.aim(eye, 0));
  const drawn: readonly Object3D[] = drawnIn(scene);
  assert.ok(drawn.length > 9);
  assert.ok(drawn.every((object: Object3D): boolean => object.layers.test(eye.layers)));
  assert.ok(drawn.every((object: Object3D): boolean => !object.layers.test(mirror.camera.layers)));
  assert.ok(new Mesh().layers.test(mirror.camera.layers));
  assert.ok(contactShadow().layers.test(new PerspectiveCamera().layers));
  mirror.dispose();
});
