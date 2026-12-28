import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import { bodyPreparer, type BodyPreparer, type BodyStage, VISITOR_BODIES } from './visitor-bodies.ts';

function record(target: Object3D, items: Object3D[]): void {
  target.traverseVisible((object: Object3D): void => {
    if (object instanceof Mesh) items.push(object);
  });
}

void test('visitors released together by a GPU fence share one frame allowance and skip departed guests', async (): Promise<void> => {
  const waiting: (() => void)[] = [];
  const frames: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => new Promise<void>((resume: () => void): void => void waiting.push(resume)),
  };
  const compiled: Object3D[] = [];
  const drawn: Object3D[] = [];
  let ready: boolean = false;
  const stage: BodyStage = {
    camera: new PerspectiveCamera(),
    scene: new Scene(),
    gpu: { mark: (): number => 1, finished: (): boolean => ready },
    compileAsync(target: Object3D): Promise<Object3D> {
      record(target, compiled);
      return Promise.resolve(target);
    },
    drawOnce: (target: Object3D): void => record(target, drawn),
    strips: (): null => null,
    initTexture: (): void => undefined,
  };
  const prepare: BodyPreparer = bodyPreparer(stage, frames);
  const crowd: Mesh[] = Array.from({ length: VISITOR_BODIES.stepsPerFrame * 2 + 1 }, (): Mesh => new Mesh(undefined, new MeshStandardMaterial()));
  const leaving: Mesh | undefined = crowd.at(-1);
  let left: boolean = false;
  const work: Promise<void>[] = crowd.map((guest: Mesh): Promise<void> => prepare(new Object3D().add(guest), (): boolean => !left || guest !== leaving));
  const step = async (): Promise<void> => {
    const before: number = compiled.length + drawn.length;
    for (const resume of waiting.splice(0)) resume();
    await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
    assert.ok(compiled.length + drawn.length - before <= VISITOR_BODIES.stepsPerFrame);
  };
  await step();
  assert.equal(compiled.length, 0);
  ready = true;
  await step();
  assert.equal(compiled.length, VISITOR_BODIES.stepsPerFrame);
  left = true;
  const finish = async (remaining: number): Promise<void> => {
    if (waiting.length === 0) return;
    assert.ok(remaining > 0);
    await step();
    await finish(remaining - 1);
  };
  await finish(crowd.length * 2);
  await Promise.all(work);
  const stayed: Set<Mesh> = new Set(crowd.slice(0, -1));
  assert.deepEqual(new Set(compiled), stayed);
  assert.deepEqual(new Set(drawn), stayed);
  assert.equal(compiled.length, stayed.size);
  assert.equal(drawn.length, stayed.size);
});
