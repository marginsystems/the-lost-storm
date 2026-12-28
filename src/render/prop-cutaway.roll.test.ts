import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, ShaderLib, Vector2, Vector3 } from 'three';
import { aimCutaway, claimCutaway, clickThrough, CUTAWAY, cutawayForWidth, frontWeight, heroBehind, highWeight, patchCutawayShader, resetCutaway, setCutawayCompany, type CutHero } from './prop-cutaway.ts';

const HERO: CutHero = { x: 0, z: 0, floor: 4 };
const RAIL_WIDTH = 2.05;
const WIDTH = 1920;
const HEIGHT = 1080;

function view(): PerspectiveCamera {
  const camera: PerspectiveCamera = new PerspectiveCamera(40, WIDTH / HEIGHT, 0.1, 200);
  camera.position.set(9.27, HERO.floor + 11.85, 9.27);
  camera.lookAt(0, HERO.floor + 0.25, 0);
  return camera;
}

function rail(): Mesh {
  const mesh: Mesh = new Mesh(new BoxGeometry(RAIL_WIDTH, 1.76, 0.3), new MeshStandardMaterial());
  mesh.position.set(0.91, HERO.floor + 0.88, 0.94);
  mesh.updateMatrixWorld();
  return mesh;
}

function railLevel(): number {
  return cutawayForWidth(RAIL_WIDTH).uCutLevel.value;
}

function pose(camera: PerspectiveCamera, frames: number, fps: number): void {
  for (let i: number = 0; i < frames; i++) aimCutaway(camera, HERO, WIDTH, HEIGHT, 1 / fps);
}

void test('terrain and foreground props share the cutaway shader but only props receive the low roll', (): void => {
  const ground = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  const prop: { fragmentShader: string; uniforms: Record<string, { value: unknown }> } = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchCutawayShader(ground);
  patchCutawayShader(prop, { value: CUTAWAY.ghost }, RAIL_WIDTH);
  assert.equal(prop.fragmentShader, ground.fragmentShader);
  assert.equal(prop.uniforms['uCutLevel'], cutawayForWidth(RAIL_WIDTH).uCutLevel);
  assert.notEqual(prop.uniforms['uCutLevel'], cutawayForWidth(Infinity).uCutLevel);
});

for (const fps of [30, 60, 120]) {
  void test(`a low roll behind a rail stays visible at ${fps} Hz without admitting clicks through the rail`, (): void => {
    const camera: PerspectiveCamera = view();
    const fence: Mesh = rail();
    const { uCutDepth, uCutFloor, uCutRadius } = cutawayForWidth(RAIL_WIDTH);
    const ground = cutawayForWidth(Infinity);
    claimCutaway([fence], null);
    try {
      assert.equal(heroBehind(HERO, camera.position, [fence]), false);
      pose(camera, fps * 2, fps);
      assert.equal(railLevel(), 0);
      assert.equal(uCutFloor.value, HERO.floor);
      const depth: number = uCutDepth.value;
      const centre: Vector3 = new Vector3(0, HERO.floor + CUTAWAY.heroHeight, 0).project(camera);
      const pointer: Vector2 = new Vector2(centre.x, centre.y);
      assert.equal(clickThrough(pointer), null);

      setCutawayCompany([{ ...HERO, x: 2, z: -2 }], true);
      pose(camera, 1, fps);
      const first: number = railLevel();
      assert.ok(first > 0 && first < 1);
      pose(camera, fps / 15, fps);
      const railPoint: Vector3 = new Vector3(0.9, HERO.floor + 1.32, 0.9).applyMatrix4(camera.matrixWorldInverse);
      const weight: number = frontWeight(uCutDepth.value, -railPoint.z) * highWeight(HERO.floor + 1.32 - uCutFloor.value) * railLevel();
      assert.ok(weight * (1 - CUTAWAY.ghost) > CUTAWAY.open + CUTAWAY.noiseDepth / 2);
      assert.equal(highWeight(HERO.floor - uCutFloor.value), 0);
      assert.equal(ground.uCutLevel.value, 0);
      assert.equal(ground.uCutFloor.value, HERO.floor);
      assert.equal(ground.uCutDepth.value, depth);
      assert.equal(uCutRadius.value, CUTAWAY.radius * HEIGHT);
      assert.equal(clickThrough(pointer), null);

      setCutawayCompany([]);
      pose(camera, 1, fps);
      const closing: number = railLevel();
      assert.ok(closing > 0 && closing < 1);
      pose(camera, fps, fps);
      assert.equal(railLevel(), 0);
      assert.equal(uCutFloor.value, HERO.floor);
      assert.equal(uCutDepth.value, depth);
    } finally {
      resetCutaway();
    }
  });
}

void test('a roll in clear sight leaves the window shut and a fresh zone forgets a low obstruction', (): void => {
  const camera: PerspectiveCamera = view();
  const fence: Mesh = rail();
  const prop = cutawayForWidth(RAIL_WIDTH);
  fence.visible = false;
  claimCutaway([fence], null);
  try {
    setCutawayCompany([], true);
    pose(camera, 8, 60);
    assert.equal(railLevel(), 0);
    fence.visible = true;
    pose(camera, 8, 60);
    assert.ok(railLevel() > CUTAWAY.open);
    claimCutaway([fence], null);
    pose(camera, 1, 60);
    assert.equal(railLevel(), 0);
    assert.equal(prop.uCutFloor.value, HERO.floor);
  } finally {
    resetCutaway();
  }
});
