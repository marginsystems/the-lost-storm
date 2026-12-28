import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, DepthTexture, Mesh, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { GroundDecalUniforms } from './ground-decal.ts';
import { GROUND_DECAL_VERTEX, awaitsDecalDraw, groundDecalBox, groundDecalPass, groundDecalUniforms, layOnGround, liftOffGround } from './ground-decal.ts';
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
  scene.updateMatrixWorld();
  camera.position.z = 10;
  camera.updateMatrixWorld();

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

interface DecalView {
  readonly anchor: Mesh;
  readonly camera: PerspectiveCamera;
  readonly uniforms: GroundDecalUniforms;
  readonly rendered: () => number;
  draw(): number;
  dispose(): void;
}

function decalView(): DecalView {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera(90, 1, 1, 100);
  const target: WebGLRenderTarget = new WebGLRenderTarget(4, 4);
  const depth: DepthTexture = new DepthTexture(4, 4);
  const { renderer, rendered } = fakeRenderer();
  const pass = groundDecalPass();
  const uniforms: GroundDecalUniforms = { ...groundDecalUniforms(1), uLiftOn: { value: 0 } };
  const material: ShaderMaterial = new ShaderMaterial({ uniforms, vertexShader: GROUND_DECAL_VERTEX });
  const anchor: Mesh = new Mesh(groundDecalBox(1), material);
  anchor.matrixAutoUpdate = false;
  layOnGround(anchor);
  scene.add(anchor);
  return {
    anchor, camera, uniforms, rendered,
    draw(): number {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      return pass.draw(renderer, scene, camera, target, depth);
    },
    dispose(): void {
      liftOffGround(anchor);
      anchor.geometry.dispose();
      material.dispose();
      target.dispose();
      depth.dispose();
    },
  };
}

void test('offscreen decals warm once and reappear on either edge as a skewed footprint crosses the view in reverse', (): void => {
  const view: DecalView = decalView();
  const { anchor, camera } = view;
  anchor.matrix.set(4, 4, 0, 22, 0, 0, 1, 100, 0, 1, 0, -10, 0, 0, 0, 1);
  assert.equal(view.draw(), 1);
  assert.equal(awaitsDecalDraw(anchor), false);
  assert.equal(view.draw(), 0);
  assert.equal(view.rendered(), 1);
  for (const [x, count] of [[19, 1], [0, 1], [-16.5, 1], [-22, 0], [-16.5, 1], [19, 1], [22, 0]] as const) {
    anchor.matrix.setPosition(x, 100, -10);
    assert.equal(view.draw(), count);
  }
  camera.position.x = 22;
  anchor.visible = false;
  assert.equal(view.draw(), 0);
  anchor.visible = true;
  assert.equal(view.draw(), 1);
  camera.position.x = 0;
  assert.equal(view.draw(), 0);
  view.dispose();
});

void test('decal culling follows the current ground level, slope headroom and perspective clipping planes', (): void => {
  const view: DecalView = decalView();
  const { anchor, camera, uniforms } = view;
  anchor.matrix.set(4, 0, 0, 0, 0, 0, 1, 100, 0, 1, 0, -10, 0, 0, 0, 1);
  assert.equal(view.draw(), 1);
  camera.position.y = 13;
  uniforms.uDecalLevel.value = 100;
  assert.equal(view.draw(), 0);
  assert.equal(uniforms.uDecalLevel.value, 0);
  uniforms.uLiftOn.value = 1;
  assert.equal(view.draw(), 1);
  camera.position.y = 16;
  assert.equal(view.draw(), 0);
  camera.position.y = 0;
  for (const [z, count] of [[2, 0], [-0.5, 1], [-100.5, 1], [-102, 0], [-10, 1]] as const) {
    anchor.matrix.setPosition(0, 100, z);
    assert.equal(view.draw(), count);
  }
  view.dispose();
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
