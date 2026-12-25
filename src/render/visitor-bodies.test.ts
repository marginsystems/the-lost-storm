import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { Worn } from '../backend/live-protocol.ts';
import type { Dressed } from './others-rigs.ts';
import { dressedFor } from './others-rigs.ts';
import type { FramePacer } from './paced-work.ts';
import type { BodyPreparer, BodyStage, Visitor, VisitorBodies, VisitorBody } from './visitor-bodies.ts';
import { bodyPreparer, createVisitorBodies } from './visitor-bodies.ts';

const CONTENT: Content = loadContent();
const COAT: Worn = { chest: 'traveller_coat', feet: 'traveller_boots' };
const STAFF: Worn = { ...COAT, weapon: 'driftwood_staff' };

interface Made extends VisitorBody {
  readonly name: string;
}

interface Preparing {
  readonly root: Object3D;
  readonly wanted: () => boolean;
  readonly finish: (failure?: Error) => void;
}

interface Bench {
  readonly bodies: VisitorBodies<Visitor, Made>;
  readonly made: Made[];
  readonly gone: Made[];
  readonly preparing: Preparing[];
  readonly asked: string[];
  readonly warnings: string[];
  readonly loaded: Set<string>;
  rig: boolean;
}

function keyOf(worn: Worn): string {
  return dressedFor(CONTENT, null, worn).key;
}

function bench(prepared: boolean = true): Bench {
  const made: Made[] = [];
  const gone: Made[] = [];
  const preparing: Preparing[] = [];
  const asked: string[] = [];
  const warnings: string[] = [];
  const loaded: Set<string> = new Set<string>([keyOf({}), keyOf(COAT), keyOf(STAFF)]);
  const prepare: BodyPreparer = (root: Object3D, wanted: () => boolean): Promise<void> =>
    new Promise<void>((resolve: () => void, reject: (failure: Error) => void): void => {
      preparing.push({ root, wanted, finish: (failure?: Error): void => (failure === undefined ? resolve() : reject(failure)) });
    });
  const state: Bench = {
    made,
    gone,
    preparing,
    asked,
    warnings,
    loaded,
    rig: true,
    bodies: createVisitorBodies<Visitor, string, Made>({
      content: CONTENT,
      rigs: { ready: (dressed: Dressed): string | null => (loaded.has(dressed.key) ? dressed.rig : null), request: (dressed: Dressed): void => void asked.push(dressed.key) },
      rigLoaded: (): boolean => state.rig,
      make: (who: Visitor, dressed: Dressed): Made => {
        const fresh: Made = { name: who.id, key: dressed.key, view: { rig: { root: new Object3D() } } };
        made.push(fresh);
        return fresh;
      },
      discard: (unwanted: Made): void => void gone.push(unwanted),
      prepare: prepared ? prepare : null,
      warn: (text: string): void => void warnings.push(text),
    }),
  };
  return state;
}

function visitor(worn: Worn, id: string = 'wayfarer'): Visitor {
  return { id, hero: null, worn };
}

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

void test('a visitor is shown only once the body is prepared, and is handed over once', async (): Promise<void> => {
  const { bodies, made, preparing } = bench();
  assert.equal(bodies.next(visitor(COAT), null), null);
  assert.equal(bodies.next(visitor(COAT), null), null);
  assert.equal(made.length, 1);
  assert.equal(preparing.length, 1);
  assert.equal(preparing[0]?.root, made[0]?.view.rig.root);
  preparing[0]?.finish();
  await settle();
  assert.equal(bodies.next(visitor(COAT), null), made[0]);
  assert.equal(bodies.next(visitor(COAT), keyOf(COAT)), null);
  assert.equal(made.length, 1);
});

void test('a change of clothes waits beside the body in view, and a newer change ends the older preparation', async (): Promise<void> => {
  const { bodies, made, gone, preparing } = bench();
  assert.equal(bodies.next(visitor(COAT), keyOf({})), null);
  assert.equal(bodies.next(visitor(STAFF), keyOf({})), null);
  assert.deepEqual(gone, [made[0]]);
  assert.equal(preparing[0]?.wanted(), false);
  assert.equal(preparing[1]?.wanted(), true);
  preparing[0].finish();
  await settle();
  assert.equal(bodies.next(visitor(STAFF), keyOf({})), null);
  preparing[1].finish();
  await settle();
  assert.equal(bodies.next(visitor(STAFF), keyOf({})), made[1]);
  assert.deepEqual(gone, [made[0]]);
});

void test('clothes put back on before the new ones were ready leave the body in view alone', (): void => {
  const { bodies, made, gone, preparing } = bench();
  assert.equal(bodies.next(visitor(STAFF), keyOf(COAT)), null);
  assert.equal(bodies.next(visitor(COAT), keyOf(COAT)), null);
  assert.deepEqual(gone, made);
  assert.equal(preparing[0]?.wanted(), false);
});

void test('a visitor who leaves takes the waiting body along, and the others keep theirs', (): void => {
  const { bodies, made, gone, preparing } = bench();
  assert.equal(bodies.next(visitor(COAT, 'first'), null), null);
  assert.equal(bodies.next(visitor(COAT, 'second'), null), null);
  bodies.leave('first');
  bodies.leave('first');
  assert.deepEqual(gone.map((unwanted: Made): string => unwanted.name), ['first']);
  assert.equal(preparing[0]?.wanted(), false);
  assert.equal(preparing[1]?.wanted(), true);
  assert.equal(made.length, 2);
});

void test('while the clothes are still loading the plain body is prepared, and gives way to the dressed one', async (): Promise<void> => {
  const { bodies, made, gone, preparing, asked, loaded } = bench();
  loaded.delete(keyOf(COAT));
  assert.equal(bodies.next(visitor(COAT), null), null);
  assert.deepEqual(asked, [keyOf(COAT)]);
  assert.equal(made[0]?.key, keyOf({}));
  preparing[0]?.finish();
  await settle();
  assert.equal(bodies.next(visitor(COAT), null), made[0]);
  assert.equal(bodies.next(visitor(COAT), keyOf({})), null);
  assert.equal(made.length, 1);
  loaded.add(keyOf(COAT));
  assert.equal(bodies.next(visitor(COAT), keyOf({})), null);
  preparing[1]?.finish();
  await settle();
  assert.equal(bodies.next(visitor(COAT), keyOf({}))?.key, keyOf(COAT));
  assert.deepEqual(gone, []);
});

void test('nothing is made before the rig itself is there', (): void => {
  const state: Bench = bench();
  state.rig = false;
  state.loaded.clear();
  assert.equal(state.bodies.next(visitor(COAT), null), null);
  assert.deepEqual(state.asked, [keyOf(COAT)]);
  assert.deepEqual(state.made, []);
});

void test('a preparation that fails still shows the visitor and says so', async (): Promise<void> => {
  const { bodies, made, preparing, warnings } = bench();
  assert.equal(bodies.next(visitor(COAT), null), null);
  preparing[0]?.finish(new Error('lost'));
  await settle();
  assert.equal(bodies.next(visitor(COAT), null), made[0]);
  assert.deepEqual(warnings, ['Preparing a visitor failed: Error: lost']);
});

void test('with nothing to prepare on, a visitor is shown at once', (): void => {
  const { bodies, made } = bench(false);
  assert.equal(bodies.next(visitor(COAT), null), made[0]);
});

interface Recorded {
  readonly stage: BodyStage;
  readonly compiled: Object3D[];
  readonly drawn: Object3D[];
  readonly queue: { placed: number; finished: number };
}

function meshesIn(target: Object3D): Object3D[] {
  const found: Object3D[] = [];
  target.traverseVisible((object: Object3D): void => {
    if (object instanceof Mesh) found.push(object);
  });
  return found;
}

function recorded(): Recorded {
  const compiled: Object3D[] = [];
  const drawn: Object3D[] = [];
  const queue: { placed: number; finished: number } = { placed: 0, finished: Infinity };
  const stage: BodyStage = {
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    compileAsync: (target: Object3D): Promise<Object3D> => {
      compiled.push(...meshesIn(target));
      return Promise.resolve(target);
    },
    drawOnce: (target: Object3D): void => void drawn.push(...meshesIn(target)),
    strips: (): null => null,
    initTexture: (): void => undefined,
    gpu: {
      mark: (): number => {
        queue.placed += 1;
        return queue.placed;
      },
      finished: (ticket: number): boolean => ticket <= queue.finished,
    },
  };
  return { stage, compiled, drawn, queue };
}

function body(...meshes: readonly Mesh[]): Object3D {
  return new Object3D().add(...meshes);
}

const MANY_FRAMES = 40;
const EVERY_FRAME: FramePacer = { next: (): Promise<void> => Promise.resolve(), now: (): number => 0 };

void test('a body is built and drawn once away from the scene before it is ready', async (): Promise<void> => {
  const { stage, compiled, drawn } = recorded();
  const coat: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const skin: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const root: Object3D = body(coat, skin);
  await bodyPreparer(stage, EVERY_FRAME)(root, (): boolean => true);
  assert.deepEqual(new Set<Object3D>(compiled), new Set<Object3D>([coat, skin]));
  assert.deepEqual(new Set<Object3D>(drawn), new Set<Object3D>([coat, skin]));
  assert.equal(root.parent, null);
  assert.equal(stage.scene.children.length, 0);
});

void test('each look waits until the graphics card is done with the one before', async (): Promise<void> => {
  const { stage, drawn, queue } = recorded();
  const waiting: (() => void)[] = [];
  const frames: FramePacer = { next: (): Promise<void> => new Promise<void>((resolve: () => void): void => void waiting.push(resolve)), now: (): number => 0 };
  const pass = async (count: number, enough: () => boolean): Promise<void> => {
    if (count === 0 || enough()) return;
    for (const resume of waiting.splice(0)) resume();
    await settle();
    await pass(count - 1, enough);
  };
  const looks: Mesh[] = [0.25, 0.5].map((alphaTest: number): Mesh => new Mesh(undefined, new MeshStandardMaterial({ alphaTest })));
  void bodyPreparer(stage, frames)(body(...looks), (): boolean => true);
  await pass(MANY_FRAMES, (): boolean => drawn.length > 0);
  assert.equal(drawn.length, 1);
  queue.finished = 0;
  await pass(MANY_FRAMES, (): boolean => drawn.length > 1);
  assert.equal(drawn.length, 1);
  queue.finished = Infinity;
  await pass(MANY_FRAMES, (): boolean => drawn.length > 1);
  assert.equal(drawn.length, 2);
});

void test('a body nobody waits for any more is not built further', async (): Promise<void> => {
  const { stage, compiled, drawn } = recorded();
  await bodyPreparer(stage, EVERY_FRAME)(body(new Mesh(undefined, new MeshStandardMaterial())), (): boolean => false);
  assert.deepEqual(compiled, []);
  assert.deepEqual(drawn, []);
});
