import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Color } from 'three';
import { Group, PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import { createRainMirror, drawReflections, easeReflections, mirrorSight, RAIN_MIRROR, RAIN_MIRROR_UNIFORMS, reflectFloor, REFLECTION_RELIEF, type MirrorRenderer, type RainMirror } from './rain-mirror.ts';

interface Seen {
  readonly mirrored: boolean;
  readonly on: number;
  readonly show: number;
  readonly image: boolean;
}

interface Bench {
  readonly mirror: RainMirror;
  readonly scene: Scene;
  readonly root: Group;
  readonly seen: Seen[];
  frame(dt?: number): readonly Seen[];
}

const HEIGHT: number = 0.4;

function bench(wet: number = 0.8): Bench {
  const scene: Scene = new Scene();
  const root: Group = new Group();
  scene.add(root);
  reflectFloor(scene, { root, receivers: [], height: HEIGHT, rain: 0.5 }, wet);
  const eye: PerspectiveCamera = new PerspectiveCamera(40, 1.8, 1, 200);
  eye.position.set(10, 14, 12);
  eye.lookAt(0, 0, 0);
  eye.updateMatrixWorld();
  const mirror: RainMirror = createRainMirror(0);
  const target: WebGLRenderTarget = new WebGLRenderTarget(640, 360);
  const seen: Seen[] = [];
  const { uRainOn, uRainShow, uRainMirror } = RAIN_MIRROR_UNIFORMS;
  const renderer: MirrorRenderer = {
    shadowMap: { autoUpdate: true, needsUpdate: false },
    getClearColor(out: Color): Color { return out.set(0); },
    getClearAlpha(): number { return 1; },
    setClearColor(): void {},
    setRenderTarget(): void {},
    render(_scene: Scene, camera: Camera): void {
      seen.push({ mirrored: camera === mirror.camera, on: uRainOn.value, show: uRainShow.value, image: uRainMirror.value !== null });
    },
  };
  return {
    mirror,
    scene,
    root,
    seen,
    frame(dt: number = 1 / 60): readonly Seen[] {
      seen.length = 0;
      easeReflections(dt);
      mirror.draw(renderer, scene, eye, target);
      return [...seen];
    },
  };
}

function framesUntil(made: Bench, passes: number, most: number = 300): readonly Seen[] {
  const shown: Seen[] = [];
  for (let index: number = 0; index < most; index += 1) {
    const drawn: readonly Seen[] = made.frame();
    const last: Seen | undefined = drawn.at(-1);
    if (last !== undefined) shown.push(last);
    if (drawn.length === passes) return shown;
  }
  throw new Error(`never drew ${passes} passes`);
}

function sizeOf({ mirror }: Bench): readonly [number, number] {
  return [mirror.target.width, mirror.target.height];
}

function largestStep(shown: readonly Seen[]): number {
  return shown.reduce((most: number, { show }: Seen, index: number): number => Math.max(most, Math.abs(show - (shown[index - 1]?.show ?? show))), 0);
}

function asNew(): void {
  drawReflections('clouds');
  drawReflections('world');
  bench(0).frame();
}

function mirrored(name: string, run: () => void): void {
  void test(name, (): void => {
    asNew();
    try {
      run();
    } finally {
      asNew();
    }
  });
}

mirrored('on a level that mirrors only the clouds, a place without any keeps its puddles and draws the scene once', (): void => {
  drawReflections('clouds');
  const made: Bench = bench();
  assert.deepEqual(made.frame(), [{ mirrored: false, on: 1, show: 0, image: false }]);
  assert.equal(mirrorSight(made.scene), undefined);
  assert.deepEqual(sizeOf(made), [1, 1]);
  assert.equal(RAIN_MIRROR_UNIFORMS.uRainOn.value, 0);
});

mirrored('a wet floor is mirrored at full strength from its first frame', (): void => {
  const made: Bench = bench();
  assert.deepEqual(made.frame(), [{ mirrored: true, on: 0, show: 0, image: false }, { mirrored: false, on: 1, show: 1, image: true }]);
  assert.deepEqual(mirrorSight(made.scene), { level: HEIGHT, unseen: RAIN_MIRROR.unreflectedLayer });
  made.root.visible = false;
  assert.equal(mirrorSight(made.scene), undefined);
});

mirrored('a change of level fades the reflection out and in again', (): void => {
  const made: Bench = bench();
  made.frame();
  drawReflections('clouds');
  const away: readonly Seen[] = framesUntil(made, 1);
  assert.ok(away.length > 6 && away.length < 60, `${away.length} frames`);
  assert.ok(largestStep(away) < 0.25);
  assert.ok(away.every(({ on }: Seen): boolean => on === 1));
  for (let index: number = 0; index < 60; index += 1) assert.equal(made.frame().length, 1);
  drawReflections('world');
  const back: readonly Seen[] = framesUntil(made, 2);
  assert.ok((back.at(-1)?.show ?? 1) < 0.25);
  for (let index: number = 0; index < 120; index += 1) made.frame();
  assert.equal(made.seen.at(-1)?.show, 1);
});

mirrored('slow frames halve the reflection first and give it up only when that was not enough', (): void => {
  const made: Bench = bench();
  made.frame();
  assert.deepEqual(sizeOf(made), [640, 360]);
  assert.equal(REFLECTION_RELIEF.give(), true);
  assert.equal(made.frame().at(-1)?.show, 1);
  assert.deepEqual(sizeOf(made), [320, 180]);
  assert.equal(REFLECTION_RELIEF.give(), true);
  assert.equal(REFLECTION_RELIEF.give(), false);
  assert.equal(made.frame().length, 2);
  assert.deepEqual(sizeOf(made), [320, 180]);
  assert.ok(largestStep(framesUntil(made, 1)) < 0.25);
  assert.deepEqual(sizeOf(made), [1, 1]);
});

mirrored('calm frames bring the reflection back one step at a time, twice at most', (): void => {
  const made: Bench = bench();
  made.frame();
  REFLECTION_RELIEF.give();
  REFLECTION_RELIEF.give();
  framesUntil(made, 1);
  assert.equal(REFLECTION_RELIEF.takeBack(), true);
  framesUntil(made, 2);
  assert.deepEqual(sizeOf(made), [320, 180]);
  assert.equal(REFLECTION_RELIEF.takeBack(), true);
  assert.equal(REFLECTION_RELIEF.takeBack(), false);
  made.frame();
  assert.deepEqual(sizeOf(made), [640, 360]);
  REFLECTION_RELIEF.give();
  REFLECTION_RELIEF.give();
  framesUntil(made, 1);
  assert.equal(REFLECTION_RELIEF.takeBack(), false);
  assert.equal(bench().frame().length, 1);
});

mirrored('the next wet zone takes one step back up', (): void => {
  const first: Bench = bench();
  first.frame();
  REFLECTION_RELIEF.give();
  REFLECTION_RELIEF.give();
  framesUntil(first, 1);
  bench(0).frame();
  const next: Bench = bench();
  assert.equal(next.frame().length, 2);
});

mirrored('a level chosen by hand or a fixed picture size brings the whole reflection back', (): void => {
  const made: Bench = bench();
  for (const restore of [(): void => REFLECTION_RELIEF.restore(), (): void => { drawReflections('clouds'); drawReflections('world'); }]) {
    made.frame();
    REFLECTION_RELIEF.give();
    REFLECTION_RELIEF.give();
    framesUntil(made, 1);
    restore();
    framesUntil(made, 2);
    assert.deepEqual(sizeOf(made), [640, 360]);
  }
});

mirrored('there is nothing to give up on dry ground or on a level that mirrors only the clouds', (): void => {
  bench(0).frame();
  assert.equal(REFLECTION_RELIEF.give(), false);
  drawReflections('clouds');
  bench().frame();
  assert.equal(REFLECTION_RELIEF.give(), false);
});
