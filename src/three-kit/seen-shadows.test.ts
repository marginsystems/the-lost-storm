import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Frustum } from 'three';
import { BoxGeometry, DirectionalLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { STAGE } from '../render/stage.ts';
import type { SeenShadows } from './seen-shadows.ts';
import { SEEN_SHADOWS, seenShadows } from './seen-shadows.ts';

interface Scenery {
  readonly storm: DirectionalLight;
  readonly viewer: PerspectiveCamera;
  readonly seen: SeenShadows;
}

const SOFT = { filterTexels: 1, rounds: 60_000, bodies: 400 } as const;

function random(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function scenery(light: Vector3 = new Vector3(STAGE.stormOffsetX, STAGE.stormOffsetY, STAGE.stormOffsetZ), eye: Vector3 = new Vector3(10, 14.1, 10)): Scenery {
  const storm: DirectionalLight = new DirectionalLight();
  const { camera } = storm.shadow;
  camera.left = -STAGE.shadowExtent;
  camera.right = STAGE.shadowExtent;
  camera.top = STAGE.shadowExtent;
  camera.bottom = -STAGE.shadowExtent;
  camera.near = 1;
  camera.far = STAGE.shadowFar;
  camera.updateProjectionMatrix();
  storm.position.copy(light);
  storm.updateMatrixWorld();
  storm.target.updateMatrixWorld();
  storm.shadow.updateMatrices(storm);
  const viewer: PerspectiveCamera = new PerspectiveCamera(40, 16 / 9, 1, 220);
  viewer.position.copy(eye);
  viewer.lookAt(0, 0, 0);
  viewer.updateMatrixWorld();
  return { storm, viewer, seen: seenShadows(storm) };
}

function kept({ storm, viewer, seen }: Scenery, sphere: Sphere): boolean {
  let answer: boolean = false;
  seen.during(viewer, (): void => {
    answer = storm.shadow.getFrustum().intersectsSphere(sphere);
  });
  return answer;
}

function onScreen({ viewer }: Scenery, point: Vector3): boolean {
  const { x, y, z } = point.clone().project(viewer);
  return Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1;
}

void test('no caster is left out that shades a point on screen, whatever the light and the view', (): void => {
  const next: () => number = random(17);
  const between = (low: number, high: number): number => low + (high - low) * next();
  let shading: number = 0;
  let dropped: number = 0;
  for (let round: number = 0; round < SOFT.rounds / SOFT.bodies; round += 1) {
    const place: Scenery = scenery(new Vector3(between(-22, 22), between(8, 30), between(-22, 22)), new Vector3(between(-15, 15), between(6, 20), between(-15, 15)));
    const box: Frustum = place.storm.shadow.getFrustum();
    const along: Vector3 = place.storm.shadow.camera.getWorldDirection(new Vector3());
    for (let body: number = 0; body < SOFT.bodies; body += 1) {
      const sphere: Sphere = new Sphere(new Vector3(between(-34, 34), between(-4, 16), between(-34, 34)), between(0.2, 6));
      const point: Vector3 = new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).setLength(sphere.radius * next()).add(sphere.center);
      const lit: Vector3 = point.clone().addScaledVector(along, between(0, 40));
      const stays: boolean = kept(place, sphere);
      if (!stays && box.intersectsSphere(sphere)) dropped += 1;
      if (!box.containsPoint(point) || !box.containsPoint(lit) || !onScreen(place, lit)) continue;
      shading += 1;
      assert.ok(stays, `${sphere.center.toArray().join(' ')} radius ${sphere.radius}`);
    }
  }
  assert.ok(shading > 1000, `${shading} shading`);
  assert.ok(dropped > SOFT.rounds / 5, `${dropped} dropped`);
});

void test('a caster outside the picture stays while it shades a point inside it, and goes when its shadow falls beside it', (): void => {
  const place: Scenery = scenery();
  const towards: Vector3 = new Vector3(STAGE.stormOffsetX, STAGE.stormOffsetY, STAGE.stormOffsetZ).normalize();
  const above: Sphere = new Sphere(towards.clone().multiplyScalar(20), 1);
  const beside: Sphere = new Sphere(new Vector3(24, 1, 0), 1);
  assert.equal(onScreen(place, above.center), false);
  assert.equal(kept(place, above), true);
  assert.equal(place.storm.shadow.getFrustum().intersectsSphere(beside), true);
  assert.equal(kept(place, beside), false);
});

void test('a mesh and a batch are asked through their own bounding spheres, as three asks them', (): void => {
  const place: Scenery = scenery();
  const geometry: BoxGeometry = new BoxGeometry();
  const material: MeshBasicMaterial = new MeshBasicMaterial();
  const lone: Mesh = new Mesh(geometry, material);
  lone.position.set(24, 1, 0);
  lone.updateMatrixWorld();
  const batch: InstancedMesh = new InstancedMesh(geometry, material, 2);
  batch.setMatrixAt(0, new Matrix4().makeTranslation(24, 1, 0));
  batch.setMatrixAt(1, new Matrix4().makeTranslation(0, 1, 0));
  const drawn: boolean[] = [];
  place.seen.during(place.viewer, (): void => {
    const frustum: Frustum = place.storm.shadow.getFrustum();
    drawn.push(lone.intersectsFrustum(frustum), batch.intersectsFrustum(frustum));
  });
  assert.deepEqual(drawn, [false, true]);
});

void test('outside a frame, and after one that failed, every caster in the shadow map is drawn', (): void => {
  const { storm, viewer, seen }: Scenery = scenery();
  const beside: Sphere = new Sphere(new Vector3(24, 1, 0), 1);
  const whole: Frustum = storm.shadow.getFrustum();
  assert.equal(whole.intersectsSphere(beside), true);
  assert.throws((): void => seen.during(viewer, (): never => {
    throw new Error('lost');
  }), /lost/);
  assert.equal(storm.shadow.getFrustum(), whole);
});

void test('the margin is wider than the blur of a shadow edge on the smallest map', (): void => {
  const smallest: number = Math.min(...Object.values(QUALITY_TIERS).map(({ shadowSize }: { readonly shadowSize: number }): number => shadowSize));
  const texel: number = (STAGE.shadowExtent * 2) / smallest;
  assert.ok(texel * (STAGE.shadowSoftness + SOFT.filterTexels) + scenery().storm.shadow.normalBias < SEEN_SHADOWS.spare);
});

void test('three still picks its casters through the frustum of the shadow', (): void => {
  const pass: string = threeSource('renderers', 'webgl', 'WebGLShadowMap.js');
  assert.deepEqual(missingLines(pass, ['shadow.updateMatrices( light, camera );', '_frustum = shadow.getFrustum( face );', '( ! object.frustumCulled || object.intersectsFrustum( _frustum ) )']), []);
  assert.ok(pass.indexOf('shadow.updateMatrices( light, camera );') < pass.indexOf('_frustum = shadow.getFrustum( face );'));
  assert.deepEqual(missingLines(threeSource('objects', 'Mesh.js'), ['return frustum.intersectsObject( this );']), []);
  assert.deepEqual(missingLines(threeSource('math', 'Frustum.js'), ['return this.intersectsSphere( _sphere );']), []);
  const renderer: string = threeSource('renderers', 'WebGLRenderer.js');
  const moved: number = renderer.indexOf('camera.matrixWorldAutoUpdate === true ) camera.updateMatrixWorld();');
  assert.ok(moved > 0 && moved < renderer.indexOf('shadowMap.render( shadowsArray, scene, camera );', moved));
});
