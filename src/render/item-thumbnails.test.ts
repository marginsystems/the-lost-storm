import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { BoxGeometry, BufferAttribute, Vector3 } from 'three';
import type { Timers } from '../backend/backend.ts';
import { beyond, oneAtATime, PORTRAIT, STUDIO_CANVAS, THUMBNAIL, turnWidth, viewportRegion } from './item-thumbnails.ts';

interface ManualTimers extends Timers {
  readonly due: (() => void)[];
}

function manualTimers(): ManualTimers {
  const due: (() => void)[] = [];
  return {
    due,
    after(_ms: number, task: () => void): () => void {
      due.push(task);
      return (): void => undefined;
    },
  };
}

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

async function fireNext(timers: ManualTimers): Promise<void> {
  await settle();
  const task: (() => void) | undefined = timers.due.shift();
  assert.ok(task !== undefined, 'no timer was waiting');
  task();
  await settle();
}

void test('each shot waits for its own timer before it runs', async (): Promise<void> => {
  const timers: ManualTimers = manualTimers();
  const done: string[] = [];
  const all: Promise<void> = oneAtATime(['sword', 'coat', 'hood'], timers, 0, (item: string): Promise<void> => {
    done.push(item);
    return Promise.resolve();
  });
  await settle();
  assert.deepEqual(done, []);
  await fireNext(timers);
  assert.deepEqual(done, ['sword']);
  await fireNext(timers);
  assert.deepEqual(done, ['sword', 'coat']);
  await fireNext(timers);
  await all;
  assert.deepEqual(done, ['sword', 'coat', 'hood']);
});

void test('the next shot waits until the one before it has finished', async (): Promise<void> => {
  const timers: ManualTimers = manualTimers();
  const finishers: (() => void)[] = [];
  const started: string[] = [];
  const all: Promise<void> = oneAtATime(['sword', 'coat'], timers, 0, (item: string): Promise<void> => {
    started.push(item);
    return new Promise<void>((resolve: () => void): void => {
      finishers.push(resolve);
    });
  });
  await fireNext(timers);
  assert.deepEqual(started, ['sword']);
  assert.equal(timers.due.length, 0);
  for (const finish of finishers.splice(0)) finish();
  await fireNext(timers);
  assert.deepEqual(started, ['sword', 'coat']);
  for (const finish of finishers.splice(0)) finish();
  await all;
});

function count(geometry: BufferGeometry, name: string): number {
  const held: unknown = geometry.getAttribute(name);
  return held instanceof BufferAttribute ? held.count : 0;
}

void test('the hand drawn with a glove is the arm piece cut at the wrist: only whole triangles past the cut are kept', (): void => {
  const arm: BoxGeometry = new BoxGeometry(2, 0.1, 0.1, 20, 1, 1);
  const hand: BufferGeometry = beyond(arm, 0.5);
  const positions: unknown = hand.getAttribute('position');
  assert.ok(positions instanceof BufferAttribute);
  assert.ok(positions.count > 0 && positions.count % 3 === 0);
  let least: number = Infinity;
  let most: number = -Infinity;
  for (let index: number = 0; index < positions.count; index += 1) {
    least = Math.min(least, positions.getX(index));
    most = Math.max(most, positions.getX(index));
  }
  assert.ok(least >= 0.5 - 1e-6, `a triangle reaches back to ${least}`);
  assert.ok(Math.abs(most - 1) < 1e-6);
  assert.equal(count(hand, 'normal'), positions.count);
  assert.equal(count(hand, 'uv'), positions.count);
  assert.equal(hand.index, null);
  assert.equal(count(beyond(arm, 2), 'position'), 0);
});

void test('the cut hand holds the same triangles as unpacking the whole arm first, in the same order', (): void => {
  const arm: BoxGeometry = new BoxGeometry(2, 0.3, 0.2, 9, 2, 2);
  const whole: BufferGeometry = arm.toNonIndexed();
  const packed: BufferGeometry = beyond(arm, 0.2);
  const unpacked: BufferGeometry = beyond(whole, 0.2);
  for (const name of ['position', 'normal', 'uv']) {
    const one: unknown = packed.getAttribute(name);
    const other: unknown = unpacked.getAttribute(name);
    assert.ok(one instanceof BufferAttribute && other instanceof BufferAttribute);
    assert.ok(one.count > 0);
    assert.deepEqual([...one.array], [...other.array]);
  }
});

void test('a turning figure is framed on the widest it gets in a whole turn, so a held blade never leaves the picture', (): void => {
  assert.equal(turnWidth(new Vector3(0.6, 1.8, 0.8)), 1);
  assert.ok(turnWidth(new Vector3(0.4, 1.8, 1.2)) >= 1.2);
  assert.ok(turnWidth(new Vector3(0.4, 1.8, 1.2)) >= 0.4);
});

void test('the studio canvas holds both a portrait and a thumbnail, so drawing one after the other never resizes it', (): void => {
  assert.ok(STUDIO_CANVAS.width >= PORTRAIT.width && STUDIO_CANVAS.height >= PORTRAIT.height);
  assert.ok(STUDIO_CANVAS.width >= THUMBNAIL.size && STUDIO_CANVAS.height >= THUMBNAIL.size);
});

void test('a viewport at the bottom left of the drawing buffer is read from the bottom left of the canvas', (): void => {
  assert.deepEqual(viewportRegion(720, 128, 128), { x: 0, y: 592, width: 128, height: 128 });
  assert.deepEqual(viewportRegion(720, 480, 720), { x: 0, y: 0, width: 480, height: 720 });
});
