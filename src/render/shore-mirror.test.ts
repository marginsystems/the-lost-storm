import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Color, ColorRepresentation, Object3D, Vector2, WebGLRenderTarget } from 'three';
import { BoxGeometry, InstancedMesh, Vector3 } from 'three';
import type { Vec2 } from '../../sim/math.ts';
import { fromShore } from '../../sim/world/shore.ts';
import { CAMERA } from './iso-camera.ts';
import { shoreGroundParts } from './shore-ground-shader.ts';
import type { ShoreMirror } from './shore-mirror.ts';
import { createShoreMirror, mirrorLean, mirrorSun, SHORE_MIRROR } from './shore-mirror.ts';
import type { ShadeRenderer } from './shore-shade.ts';
import { STAGE } from './stage.ts';

interface Drawn {
  readonly renderer: ShadeRenderer;
  readonly scenes: Object3D[];
}

function drawing(): Drawn {
  const scenes: Object3D[] = [];
  let target: WebGLRenderTarget | null = null;
  const renderer: ShadeRenderer = {
    autoClear: false,
    getClearAlpha: (): number => 1,
    getClearColor: (into: Color): Color => into.set(0x223344),
    getRenderTarget: (): WebGLRenderTarget | null => target,
    render: (scene: Object3D, _camera: Camera): void => void scenes.push(scene),
    setClearColor: (_color: ColorRepresentation, _opacity?: number): void => undefined,
    setRenderTarget: (next: WebGLRenderTarget | null): void => { target = next; },
  };
  return { renderer, scenes };
}

void test('a reflection leans away from the camera whichever way the shore faces', (): void => {
  const yaw: number = (CAMERA.yawDegrees * Math.PI) / 180;
  for (const turn of [0, 0.7, 2.1, 4.4]) {
    const facing: Vec2 = { x: Math.sin(turn), z: Math.cos(turn) };
    const lean: Vector2 = mirrorLean(facing);
    const world: Vec2 = fromShore({ at: { x: 0, z: 0 }, facing, returned: false }, { x: lean.x, z: lean.y });
    assert.ok(Math.abs(world.x + Math.sin(yaw) * SHORE_MIRROR.reach) < 1e-9);
    assert.ok(Math.abs(world.z + Math.cos(yaw) * SHORE_MIRROR.reach) < 1e-9);
  }
});

void test('a reflected stone is lit from the side the storm light comes from', (): void => {
  const facing: Vec2 = { x: Math.sin(0.7), z: Math.cos(0.7) };
  const sun: Vector3 = mirrorSun(facing);
  const world: Vec2 = fromShore({ at: { x: 0, z: 0 }, facing, returned: false }, { x: sun.x, z: sun.z });
  const storm: Vector3 = new Vector3(STAGE.stormOffsetX, STAGE.stormOffsetY, STAGE.stormOffsetZ).normalize();
  assert.ok(new Vector3(world.x, sun.y, world.z).distanceTo(storm) < 1e-9);
});

void test('the reflections are drawn once, and again only when the shore turns', (): void => {
  const mirror: ShoreMirror = createShoreMirror(false);
  const { renderer, scenes }: Drawn = drawing();
  assert.equal(mirror.bake(renderer), false);
  mirror.cast([new InstancedMesh(new BoxGeometry(), undefined, 2)]);
  mirror.face({ x: 0, z: 1 });
  assert.equal(mirror.bake(renderer), true);
  assert.equal(mirror.bake(renderer), false);
  mirror.face({ x: 0, z: 1 });
  assert.equal(mirror.bake(renderer), false);
  mirror.face({ x: 1, z: 0 });
  assert.equal(mirror.bake(renderer), true);
  assert.equal(scenes.length, 2);
  mirror.dispose();
});

void test('only standing water reads the reflection', (): void => {
  const { glow } = shoreGroundParts();
  const gate: number = glow.indexOf('if ( stillPool >');
  assert.ok(gate > 0);
  assert.ok(glow.indexOf('uMirror,') > gate);
});
