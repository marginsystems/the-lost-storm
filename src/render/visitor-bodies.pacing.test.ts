import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { Worn } from '../backend/live-protocol.ts';
import type { Dressed } from './others-rigs.ts';
import { dressedFor } from './others-rigs.ts';
import type { Visitor, VisitorBody } from './visitor-bodies.ts';
import { createVisitorBodies } from './visitor-bodies.ts';

const CONTENT: Content = loadContent();
const COAT: Worn = { chest: 'traveller_coat', feet: 'traveller_boots' };

function newcomer(id: string): Visitor {
  return { id, hero: null, worn: COAT };
}

void test('arrivals share one fit per frame while completed visitors can appear immediately', async (): Promise<void> => {
  const made: string[] = [];
  const bodies = createVisitorBodies<Visitor, string, VisitorBody>({
    content: CONTENT,
    rigs: { ready: (dressed: Dressed): string => dressed.rig, request: (): never => assert.fail() },
    rigLoaded: (): boolean => true,
    make(visitor: Visitor, dressed: Dressed): VisitorBody {
      made.push(visitor.id);
      return { key: dressed.key, view: { rig: { root: new Object3D() } } };
    },
    discard: (): never => assert.fail(),
    prepare: (): Promise<void> => Promise.resolve(),
    warn: (message: string): never => assert.fail(message),
  });
  const crowd: Visitor[] = Array.from({ length: 10 }, (_: unknown, i: number): Visitor => newcomer(String(i)));
  const shown: Map<string, string> = new Map<string, string>();
  const showFrame = async (frame: number): Promise<void> => {
    for (const visitor of crowd) {
      const ready: VisitorBody | null = bodies.next(visitor, shown.get(visitor.id) ?? null, frame);
      if (ready !== null) shown.set(visitor.id, ready.key);
    }
    assert.equal(made.length, Math.min(frame + 1, crowd.length));
    assert.equal(shown.size, frame);
    if (frame === crowd.length) return;
    await Promise.resolve();
    await showFrame(frame + 1);
  };
  await showFrame(0);
  assert.deepEqual(made, crowd.map((visitor: Visitor): string => visitor.id));
});

void test('requests continue after a fit and deferred visitors use the latest clothes and hero', (): void => {
  const plain: string = dressedFor(CONTENT, null, {}).key;
  const coat: string = dressedFor(CONTENT, null, COAT).key;
  assert.notEqual(plain, coat);
  const made: string[] = [];
  const requested: string[] = [];
  let waiting: boolean = true;
  const bodies = createVisitorBodies<Visitor, string, VisitorBody>({
    content: CONTENT,
    rigs: {
      ready: (dressed: Dressed): string | null => (waiting && dressed.key === coat ? null : dressed.rig),
      request: (dressed: Dressed): void => void requested.push(dressed.key),
    },
    rigLoaded: (): boolean => true,
    make(visitor: Visitor, dressed: Dressed): VisitorBody {
      made.push(visitor.id);
      return { key: dressed.key, view: { rig: { root: new Object3D() } } };
    },
    discard: (): never => assert.fail(),
    prepare: null,
    warn: (message: string): never => assert.fail(message),
  });
  const changing = { ...newcomer('changing') };
  assert.equal(bodies.next(newcomer('first'), null, 1)?.key, plain);
  assert.equal(bodies.next(changing, null, 1), null);
  assert.deepEqual(requested, [coat, coat]);
  bodies.leave('first');
  waiting = false;
  changing.worn = { ...COAT, weapon: 'driftwood_staff' };
  const staff: string = dressedFor(CONTENT, null, changing.worn).key;
  assert.notEqual(staff, coat);
  assert.equal(bodies.next(changing, null, 2)?.key, staff);
  changing.hero = CONTENT.player.hero.id === 'woman' ? 'man' : 'woman';
  const swapped: string = dressedFor(CONTENT, changing.hero, changing.worn).key;
  assert.notEqual(swapped, staff);
  assert.equal(bodies.next(changing, staff, 3)?.key, swapped);
  assert.deepEqual(made, ['first', 'changing', 'changing']);
});

void test('a prepared fallback retires when the outfit is ready but this frame already fitted someone else', async (): Promise<void> => {
  const coat: string = dressedFor(CONTENT, null, COAT).key;
  const plain: string = dressedFor(CONTENT, null, {}).key;
  const visitor: Visitor = newcomer('waiting');
  const made: string[] = [];
  const discarded: string[] = [];
  let loaded: boolean = false;
  const bodies = createVisitorBodies<Visitor, string, VisitorBody>({
    content: CONTENT,
    rigs: {
      ready: (dressed: Dressed): string | null => (loaded || dressed.key === plain ? dressed.rig : null),
      request: (): void => undefined,
    },
    rigLoaded: (): boolean => true,
    make(_visitor: Visitor, dressed: Dressed): VisitorBody {
      made.push(dressed.key);
      return { key: dressed.key, view: { rig: { root: new Object3D() } } };
    },
    discard: (body: VisitorBody): void => void discarded.push(body.key),
    prepare: (): Promise<void> => Promise.resolve(),
    warn: (message: string): never => assert.fail(message),
  });
  assert.equal(bodies.next(visitor, null, 1), null);
  await Promise.resolve();
  loaded = true;
  assert.equal(bodies.next(newcomer('other'), null, 2), null);
  assert.equal(bodies.next(visitor, null, 2), null);
  assert.deepEqual(discarded, [plain]);
  assert.deepEqual(made, [plain, coat]);
  assert.equal(bodies.next(visitor, null, 3), null);
  await Promise.resolve();
  assert.equal(bodies.next(visitor, null, 4)?.key, coat);
  assert.deepEqual(made, [plain, coat, coat]);
});
