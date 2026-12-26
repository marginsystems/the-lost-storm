import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { GROUND_DECAL } from './ground-decal.ts';
import type { GroundStains, StainSpot } from './ground-stains.ts';
import { CHAR, createGroundStains, FALLEN_POOL, GROUND_STAINS, groundStainKeeper, killStain, STAIN_LOOKS, stainGrown, stainShown, stainTurn } from './ground-stains.ts';

const STEP: number = 1 / 60;
const SPOT: StainSpot = { x: 2, z: 3, dirX: 1, dirZ: 0, radius: 1, strength: 1, wait: 0.1 };

interface Floor {
  readonly stains: GroundStains;
  readonly shown: () => readonly Object3D[];
  readonly run: (seconds: number) => void;
}

function floor(): Floor {
  const scene: Group = new Group();
  const stains: GroundStains = createGroundStains(scene, (): number => 0.5);
  return {
    stains,
    shown: (): readonly Object3D[] => scene.children.filter((child: Object3D): boolean => child.visible),
    run: (seconds: number): void => {
      for (let clock: number = 0; clock < seconds; clock += STEP) stains.update(STEP);
    },
  };
}

function shownBy(mesh: Object3D): number {
  assert.ok(mesh instanceof Mesh && mesh.material instanceof ShaderMaterial);
  return Number(must(mesh.material.uniforms['uShown'], 'uShown').value);
}

void test('a stain lands a moment after the blow, lies for a while, then fades out and is gone', (): void => {
  const { stains, shown, run } = floor();
  stains.lay(STAIN_LOOKS.flesh, SPOT);
  assert.equal(shown().length, 0);
  run(SPOT.wait + GROUND_STAINS.showIn * 2);
  assert.equal(shown().length, 1);
  assert.equal(shownBy(must(shown()[0], 'stain')), 1);
  run(GROUND_STAINS.life - GROUND_STAINS.fade / 2);
  const late: number = shownBy(must(shown()[0], 'stain'));
  assert.ok(late > 0 && late < 1, `${late}`);
  run(GROUND_STAINS.fade);
  assert.equal(shown().length, 0);
});

void test('no stain appears or goes in one frame, and a splash spreads as it lands', (): void => {
  for (let age: number = 0; age < GROUND_STAINS.life; age += STEP) assert.ok(Math.abs(stainShown(age + STEP) - stainShown(age)) < 0.3, `${age}`);
  assert.equal(stainShown(0), 0);
  assert.equal(stainShown(GROUND_STAINS.life), 0);
  assert.ok(stainGrown(0.05) < stainGrown(0.2) && stainGrown(1) > 0.99);
});

void test('the pool under a fallen hero keeps widening for seconds, where a splash is done at once', (): void => {
  const pace: number = must(FALLEN_POOL.pace, 'pace');
  assert.ok(stainGrown(0.3) > 0.9 && stainGrown(0.3, pace) < 0.4);
  assert.ok(stainGrown(1, pace) < 0.75 && stainGrown(4, pace) > 0.95);
});

void test('a crowded floor lets its oldest marks go first, faded and never cut', (): void => {
  const { stains, shown, run } = floor();
  for (let laid: number = 0; laid < GROUND_STAINS.kept + 2; laid += 1) {
    stains.lay(STAIN_LOOKS.flesh, { ...SPOT, x: laid });
    run(0.3);
  }
  assert.ok(shown().length > GROUND_STAINS.kept - 1);
  run(GROUND_STAINS.hurry * 2);
  assert.ok(shown().length <= GROUND_STAINS.kept);
  assert.equal(shown().some((mesh: Object3D): boolean => mesh.position.x === 0), false);
  assert.equal(shown().some((mesh: Object3D): boolean => mesh.position.x === GROUND_STAINS.kept + 1), true);
  stains.clear();
  assert.equal(shown().length, 0);
});

void test('a splash is thrown the way the blow went', (): void => {
  for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const mesh: Mesh = new Mesh();
    mesh.rotation.set(-Math.PI / 2, 0, stainTurn(x, z));
    const along: Vector3 = new Vector3(0, 1, 0).applyEuler(mesh.rotation);
    assert.ok(along.distanceTo(new Vector3(x, 0, z)) < 1e-6, `${x} ${z}`);
  }
});

void test('fire and lightning leave char, a blade leaves what the body is made of', (): void => {
  assert.equal(killStain('flesh', 'lightning'), CHAR);
  assert.equal(killStain('bone', 'burn'), CHAR);
  assert.equal(killStain('bone', 'none'), STAIN_LOOKS.bone);
  assert.equal(killStain('hide', 'water'), STAIN_LOOKS.hide);
});

void test('a stain only darkens the lit floor, lies on the decal layer and has a safe shader', (): void => {
  const keeper: Mesh = groundStainKeeper();
  assert.ok(keeper.material instanceof ShaderMaterial);
  assert.deepEqual(unsafeGlsl(keeper.material.fragmentShader), []);
  const shader: string = keeper.material.fragmentShader;
  const gate: number = shader.indexOf('if (share <= 0.0 || rim <= 0.0 || uShown <= 0.0) discard;');
  assert.ok(gate > 0 && gate < shader.indexOf('float rough = decalNoise'));
  const limit: number = shader.indexOf('if (growth == 0.0) return 0.0;');
  assert.ok(limit > 0 && limit < shader.indexOf('for (int j = -1;'));
  assert.ok(shader.includes('crackLip(p, mask) * rim * uShown * share'));
  assert.equal(keeper.layers.isEnabled(GROUND_DECAL.layer), true);
  for (const look of [CHAR, FALLEN_POOL, ...Object.values(STAIN_LOOKS)]) assert.ok(look.tint.every((share: number): boolean => share > 0 && share < 1));
});
