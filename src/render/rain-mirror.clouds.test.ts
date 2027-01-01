import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Color } from 'three';
import { Group, Object3D, PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import { createRainMirror, drawReflections, easeReflections, mirrorSight, RAIN_MIRROR, RAIN_MIRROR_UNIFORMS, reflectFloor, REFLECTION_RELIEF, type MirrorRenderer, type RainMirror } from './rain-mirror.ts';

interface Pass {
  readonly drawn: 'clouds' | 'mirrored scene' | 'scene';
  readonly behind: boolean;
  readonly over: number;
  readonly show: number;
}

interface Bench {
  readonly mirror: RainMirror;
  readonly scene: Scene;
  readonly root: Group;
  readonly clouds: Object3D;
  readonly shadows: boolean[];
  readonly moved: boolean[];
  frame(mobileStep?: number): readonly Pass[];
}

const WIDE: number = 640;
const HIGH: number = 360;
const CLOUDS_ALONE: readonly Pass[] = [{ drawn: 'clouds', behind: true, over: 0, show: 0 }, { drawn: 'scene', behind: false, over: 0, show: 1 }];

function bench(wetness: number = 0.8): Bench {
  const scene: Scene = new Scene();
  const root: Group = new Group();
  const clouds: Object3D = new Object3D();
  clouds.visible = false;
  root.add(clouds);
  scene.add(root);
  let over: number = 0;
  reflectFloor(scene, { root, receivers: [], height: 0, rain: 0.5, clouds, cover: { lay(share: number): void { over = share; } } }, wetness);
  const eye: PerspectiveCamera = new PerspectiveCamera(40, WIDE / HIGH, 1, 200);
  eye.position.set(10, 14, 12);
  eye.lookAt(0, 0, 0);
  eye.updateMatrixWorld();
  const mirror: RainMirror = createRainMirror(0);
  const target: WebGLRenderTarget = new WebGLRenderTarget(WIDE, HIGH);
  const passes: Pass[] = [];
  const shadows: boolean[] = [];
  const moved: boolean[] = [];
  const renderer: MirrorRenderer = {
    shadowMap: { autoUpdate: true, needsUpdate: false },
    getClearColor(out: Color): Color { return out.set(0); },
    getClearAlpha(): number { return 1; },
    setClearColor(): void {},
    setRenderTarget(): void {},
    render(view: Object3D, camera: Camera): void {
      const drawn: Pass['drawn'] = view === clouds ? 'clouds' : camera === mirror.camera ? 'mirrored scene' : 'scene';
      passes.push({ drawn, behind: clouds.visible, over, show: RAIN_MIRROR_UNIFORMS.uRainShow.value });
      if (drawn !== 'scene') return;
      shadows.push(renderer.shadowMap.autoUpdate);
      moved.push(scene.matrixWorldAutoUpdate);
    },
  };
  return {
    mirror,
    scene,
    root,
    clouds,
    shadows,
    moved,
    frame(mobileStep: number = 0): readonly Pass[] {
      passes.length = 0;
      easeReflections(1 / 60);
      mirror.draw(renderer, scene, eye, target, mobileStep);
      return [...passes];
    },
  };
}

function sizeOf({ mirror }: Bench): readonly [number, number] {
  return [mirror.target.width, mirror.target.height];
}

function asNew(): void {
  drawReflections('clouds');
  drawReflections('world');
  bench(0).frame();
}

function wet(name: string, run: () => void): void {
  void test(name, (): void => {
    asNew();
    try {
      run();
    } finally {
      asNew();
    }
  });
}

function untilCloudsAlone(made: Bench): readonly Pass[] {
  const mirrored: Pass[] = [];
  for (let index: number = 0; index < 300; index += 1) {
    const passes: readonly Pass[] = made.frame();
    assert.equal(passes.at(-1)?.show, 1);
    if (passes[0]?.drawn === 'clouds') return mirrored;
    mirrored.push(...passes.slice(0, 1));
  }
  throw new Error('the scene never left the reflection');
}

wet('a level that mirrors only the clouds draws them alone, into a small picture, and leaves the scene to its one pass', (): void => {
  drawReflections('clouds');
  const made: Bench = bench();
  assert.deepEqual(made.frame(), CLOUDS_ALONE);
  assert.deepEqual(sizeOf(made), [WIDE * RAIN_MIRROR.cloudSize, HIGH * RAIN_MIRROR.cloudSize]);
  assert.equal(mirrorSight(made.scene), undefined);
  assert.deepEqual([made.shadows.at(-1), made.moved.at(-1)], [true, true]);
});

wet('the whole reflection has the clouds behind the scene and none over it', (): void => {
  const made: Bench = bench();
  assert.deepEqual(made.frame(), [{ drawn: 'mirrored scene', behind: true, over: 0, show: 0 }, { drawn: 'scene', behind: false, over: 0, show: 1 }]);
  assert.deepEqual(sizeOf(made), [WIDE, HIGH]);
  assert.deepEqual([made.shadows.at(-1), made.moved.at(-1)], [false, false]);
});

wet('a reflection that is given up sinks into the clouds without a jump', (): void => {
  const made: Bench = bench();
  made.frame();
  REFLECTION_RELIEF.give();
  REFLECTION_RELIEF.give();
  const over: readonly number[] = untilCloudsAlone(made).map((pass: Pass): number => pass.over);
  assert.ok(over.length > 6 && over.length < 60, `${over.length} frames`);
  over.forEach((share: number, index: number): void => {
    const rise: number = share - (over[index - 1] ?? 0);
    assert.ok(rise >= 0 && rise < 0.25, `${share} after ${over[index - 1] ?? 0}`);
  });
  assert.ok((over.at(-1) ?? 0) > 0.75);
  assert.deepEqual(made.frame(), CLOUDS_ALONE);
});

wet('until the photograph of the clouds has arrived the water is clear', (): void => {
  drawReflections('clouds');
  const made: Bench = bench();
  made.clouds.removeFromParent();
  assert.deepEqual(made.frame(), [{ drawn: 'scene', behind: false, over: 0, show: 0 }]);
  assert.deepEqual(sizeOf(made), [1, 1]);
  made.root.add(made.clouds);
  assert.deepEqual(made.frame(), CLOUDS_ALONE);
});

wet('on a phone the clouds are kept for a frame while the view stands still', (): void => {
  drawReflections('clouds');
  const made: Bench = bench();
  assert.deepEqual([made.frame(1 / 30).length, made.frame(1 / 30).length, made.frame(1 / 30).length], [2, 1, 2]);
});
