import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, DepthTexture, PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { awaitsDecalDraw, groundDecalPass } from './ground-decal.ts';
import { createGroundLight, GROUND_LIGHT_FRAGMENT } from './ground-light.ts';

function isRenderer(value: unknown): value is WebGLRenderer {
  return typeof value === 'object' && value !== null && 'render' in value;
}

function fakeRenderer(): { readonly renderer: WebGLRenderer; readonly rendered: () => number } {
  let count: number = 0;
  const candidate: unknown = {
    autoClear: true,
    info: { autoReset: true },
    setRenderTarget(): void {},
    render(): void {
      count += 1;
    },
  };
  assert.ok(isRenderer(candidate));
  return { renderer: candidate, rendered: (): number => count };
}

void test('groundDecalPass draws zero-strength keepers once for warmup then skips them while keeping active proxies contiguous', (): void => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera(30, 1, 1, 100);
  const target: WebGLRenderTarget = new WebGLRenderTarget(4, 4);
  const depth: DepthTexture = new DepthTexture(4, 4);
  const { renderer, rendered } = fakeRenderer();
  const pass = groundDecalPass();
  const look = { fill: 0.5, band: 0.5, width: 0.2, wobble: 0 };
  const keeper = createGroundLight(new Color(0xffffff), { kind: 'round', radius: 2, inner: 0, arc: Math.PI * 2 }, look);
  const live = createGroundLight(new Color(0x66ccff), { kind: 'round', radius: 2, inner: 0, arc: Math.PI * 2 }, look);
  live.setNow(0.8);
  scene.add(keeper.mesh, live.mesh);

  assert.equal(awaitsDecalDraw(keeper.mesh), true);
  assert.equal(pass.draw(renderer, scene, camera, target, depth), 2);
  assert.equal(awaitsDecalDraw(keeper.mesh), false);
  assert.equal(rendered(), 1);

  assert.equal(pass.draw(renderer, scene, camera, target, depth), 1);
  assert.equal(rendered(), 2);

  live.setNow(0);
  assert.equal(pass.draw(renderer, scene, camera, target, depth), 0);
  assert.equal(rendered(), 2);

  keeper.setNow(0.5);
  assert.equal(pass.draw(renderer, scene, camera, target, depth), 1);
  assert.equal(rendered(), 3);

  keeper.dispose();
  live.dispose();
  target.dispose();
  depth.dispose();
});

void test('ground-light rejects outside reach and sector before floorShareAt and guards optional noise', (): void => {
  assert.deepEqual(unsafeGlsl(GROUND_LIGHT_FRAGMENT), []);
  const mainBody: string = GROUND_LIGHT_FRAGMENT.slice(GROUND_LIGHT_FRAGMENT.lastIndexOf('void main()'));
  const surfaceAt: number = mainBody.indexOf('decalSurface(');
  const reachAt: number = mainBody.indexOf('if (uLane <= 0.5 && r > litReach()) discard;');
  const sectorAt: number = mainBody.indexOf('if (uLane == 0.0 && sector == 0.0) discard;');
  const floorAt: number = mainBody.indexOf('floorShareAt(');
  const glowDiscard: number = mainBody.indexOf('if (glow <= 0.001 && uFractures <= 0.0) discard;');
  assert.ok(surfaceAt > 0 && surfaceAt < reachAt);
  assert.ok(reachAt < sectorAt);
  assert.ok(sectorAt < floorAt);
  assert.ok(glowDiscard > floorAt);
});
