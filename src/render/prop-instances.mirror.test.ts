import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Color } from 'three';
import { BoxGeometry, DirectionalLight, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget } from 'three';
import { cullStaticProps, propPlacements } from './prop-instances.ts';
import { createRainMirror, reflectFloor, type MirrorRenderer, type RainMirror } from './rain-mirror.ts';
import { drawSeenCells, stillCellsIn } from './still-cells.ts';

function crags(parent: Group | Scene, shadows: () => boolean = (): boolean => false, transparent: boolean = false): InstancedMesh {
  const mesh: InstancedMesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ transparent }), 2);
  mesh.castShadow = true;
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 6.5, -5));
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(0, 6.5, 5));
  parent.add(mesh);
  cullStaticProps(mesh, shadows);
  return mesh;
}

function submitted(mesh: InstancedMesh, camera: Camera): number[] {
  const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  if (!mesh.intersectsFrustum(view)) return [];
  return Array.from({ length: mesh.count }, (_: unknown, index: number): number => new Vector3().setFromMatrixPosition(mesh.getMatrixAt(index, new Matrix4())).z);
}

interface WetScene {
  readonly root: Group;
  readonly eye: PerspectiveCamera;
  readonly mirror: RainMirror;
  draw(step: number, visit: (camera: Camera) => void): void;
  dispose(): void;
}

function wetScene(): WetScene {
  const scene: Scene = new Scene();
  const root: Group = new Group();
  scene.add(root);
  const release = reflectFloor(scene, { root, receivers: [], height: 0, rain: 0.8 }, 0.8);
  const eye: PerspectiveCamera = new PerspectiveCamera(36, 1, 0.1, 120);
  eye.position.set(0, 10, 10);
  eye.lookAt(0, 0, 0);
  const mirror: RainMirror = createRainMirror(0);
  const target: WebGLRenderTarget = new WebGLRenderTarget(470, 847);
  return {
    root, eye, mirror,
    draw(step: number, visit: (camera: Camera) => void): void {
      const renderer: MirrorRenderer = {
        shadowMap: { autoUpdate: false, needsUpdate: false },
        getClearColor(out: Color): Color { return out; },
        getClearAlpha(): number { return 1; },
        setClearColor(): void {},
        setRenderTarget(): void {},
        render(drawn: Scene, camera: Camera): void {
          drawn.updateMatrixWorld();
          visit(camera);
        },
      };
      mirror.draw(renderer, scene, eye, target, step);
    },
    dispose(): void {
      release();
      mirror.dispose();
      target.dispose();
    },
  };
}

void test('wet floors see separate cells from the main camera and leave its culling intact', (): void => {
  const wet: WetScene = wetScene();
  const still = stillCellsIn(wet.root);
  const light: DirectionalLight = new DirectionalLight();
  const rock = (z: number): Mesh => {
    const mesh: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    mesh.position.set(0, 6.5, z);
    still.hold(mesh);
    return mesh;
  };
  const back: Mesh = rock(-5);
  const front: Mesh = rock(5);
  const shown = (): boolean[] => [back.parent?.visible === true, front.parent?.visible === true];
  const frame = (step: number): boolean[][] => {
    const draws: boolean[][] = [];
    drawSeenCells(wet.eye, light, (): void => wet.draw(step, (camera: Camera): void => {
      const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const expected: boolean[] = [view.intersectsObject(back), view.intersectsObject(front)];
      assert.deepEqual(shown(), expected);
      draws.push(shown());
    }));
    return draws;
  };
  try {
    assert.deepEqual(frame(1 / 30), [[true, false], [false, true]]);
    assert.deepEqual(frame(1 / 30), [[false, true]]);
    assert.deepEqual(frame(0), [[true, false], [false, true]]);
    wet.eye.position.z = -10;
    wet.eye.lookAt(0, 0, 0);
    assert.deepEqual(frame(1 / 30), [[false, true], [true, false]]);
    drawSeenCells(wet.eye, light, (): void => {
      assert.throws((): void => wet.draw(0.2, (): never => {
        assert.deepEqual(shown(), [false, true]);
        throw new Error('mirror interrupted');
      }), /mirror interrupted/);
      assert.deepEqual(shown(), [true, false]);
    });
    assert.deepEqual(shown(), [true, true]);
    light.castShadow = true;
    drawSeenCells(wet.eye, light, (): void => {
      const before: boolean[] = shown();
      wet.draw(0, (camera: Camera): void => {
        assert.deepEqual(shown(), camera === wet.mirror.camera ? [true, true] : before);
      });
    });
  } finally {
    still.dispose();
    wet.dispose();
  }
});

void test('different mobile mirror and main crags share a stable matrix prefix even across mirror reuse', (): void => {
  const wet: WetScene = wetScene();
  const mesh: InstancedMesh = crags(wet.root);
  const frame = (step: number): number[][] => {
    const draws: number[][] = [];
    wet.draw(step, (camera: Camera): void => { draws.push(submitted(mesh, camera)); });
    return draws;
  };
  try {
    const start: number = mesh.instanceMatrix.version;
    assert.deepEqual(frame(1 / 30), [[5, -5], [5]]);
    assert.deepEqual(frame(1 / 30), [[5]]);
    assert.deepEqual(frame(1 / 30), [[5, -5], [5]]);
    assert.deepEqual(frame(0.2), [[5, -5], [5]]);
    assert.equal(mesh.instanceMatrix.version, start + 1);
    assert.equal(new Vector3().setFromMatrixPosition(propPlacements(mesh).getMatrixAt(0, new Matrix4())).z, -5);
    wet.eye.position.z = -10;
    wet.eye.lookAt(0, 0, 0);
    assert.deepEqual(frame(1 / 30), [[-5, 5], [-5]]);
    assert.equal(mesh.instanceMatrix.version, start + 2);
    assert.deepEqual(frame(0), [[5], [-5]]);
    assert.equal(mesh.instanceMatrix.version, start + 4);
    assert.deepEqual(frame(0), [[5], [-5]]);
    assert.equal(mesh.instanceMatrix.version, start + 6);
  } finally {
    wet.dispose();
  }
});

void test('a failed mobile mirror leaves standalone culling independent and shadow order recoverable', (): void => {
  const wet: WetScene = wetScene();
  let shadows: boolean = false;
  const caster: InstancedMesh = crags(wet.root, (): boolean => shadows);
  const prop: InstancedMesh = crags(wet.root);
  const glass: InstancedMesh = crags(wet.root, (): boolean => false, true);
  const elsewhere: InstancedMesh = crags(new Scene());
  try {
    assert.throws((): void => wet.draw(0.2, (camera: Camera): void => {
      assert.equal(camera, wet.mirror.camera);
      assert.deepEqual(submitted(caster, camera), [5, -5]);
      assert.deepEqual(submitted(prop, camera), [5, -5]);
      assert.deepEqual(submitted(glass, camera), [-5]);
      assert.deepEqual(submitted(elsewhere, camera), [-5]);
      throw new Error('reflection interrupted');
    }), /reflection interrupted/);
    shadows = true;
    assert.deepEqual(submitted(caster, wet.eye), [-5, 5]);
    assert.deepEqual(submitted(prop, wet.mirror.camera), [-5]);
    assert.deepEqual(submitted(prop, wet.eye), [5]);
    wet.draw(0.2, (camera: Camera): void => {
      assert.deepEqual(submitted(caster, camera), [-5, 5]);
      assert.deepEqual(submitted(prop, camera), camera === wet.eye ? [5] : [5, -5]);
    });
  } finally {
    wet.dispose();
  }
});
