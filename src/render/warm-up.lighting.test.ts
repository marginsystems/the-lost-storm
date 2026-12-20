import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { DirectionalLight, Fog, FogExp2, Mesh, PerspectiveCamera, PointLight, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { lightingOf, warmUp } from './warm-up.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

interface Watched {
  readonly compiler: ShaderCompiler;
  readonly compiled: Object3D[];
  readonly drawn: Object3D[];
}

function meshes(target: Object3D): Object3D[] {
  return target.children.filter((child: Object3D): boolean => child instanceof Mesh);
}

function watched(): Watched {
  const compiled: Object3D[] = [];
  const drawn: Object3D[] = [];
  return {
    compiled,
    drawn,
    compiler: {
      compileAsync(target: Object3D): Promise<Object3D> {
        compiled.push(...meshes(target));
        return Promise.resolve(target);
      },
      drawOnce(target: Object3D): void {
        drawn.push(...meshes(target));
      },
      initTexture(): void {},
      strips: (): null => null,
    },
  };
}

void test('a mesh that stays while the lights change, such as the hero entering a new zone, is compiled and drawn again for the new lights, and only once for each', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const hero: Mesh = new Mesh();
  scene.add(hero);
  const first: PointLight = new PointLight();
  scene.add(first);
  const seen: Watched = watched();
  await warmUp(seen.compiler, scene, new PerspectiveCamera(), [], null, PACER);
  await warmUp(seen.compiler, scene, new PerspectiveCamera(), [], null, PACER);
  assert.deepEqual([seen.compiled.length, seen.drawn.length], [1, 1]);
  scene.add(new PointLight());
  await warmUp(seen.compiler, scene, new PerspectiveCamera(), [], null, PACER);
  await warmUp(seen.compiler, scene, new PerspectiveCamera(), [], null, PACER);
  assert.deepEqual(seen.compiled, [hero, hero]);
  assert.deepEqual(seen.drawn, [hero, hero]);
});

void test('the lighting a warm-up compiles for counts each kind of light, whether it casts a shadow, and the fog, but not the order or the light itself', (): void => {
  const scene: Scene = new Scene();
  const shadowed: DirectionalLight = new DirectionalLight();
  shadowed.castShadow = true;
  const point: PointLight = new PointLight();
  assert.equal(lightingOf(scene, [shadowed, point]), lightingOf(scene, [new PointLight(), shadowed]));
  assert.notEqual(lightingOf(scene, [shadowed, point]), lightingOf(scene, [new DirectionalLight(), point]));
  assert.notEqual(lightingOf(scene, [point]), lightingOf(scene, [point, new PointLight()]));
  const fogged: Scene = new Scene();
  fogged.fog = new Fog(0x000000);
  const thick: Scene = new Scene();
  thick.fog = new FogExp2(0x000000);
  assert.equal(new Set([lightingOf(scene, [point]), lightingOf(fogged, [point]), lightingOf(thick, [point])]).size, 3);
});
