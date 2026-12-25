import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type Object3D } from 'three';
import { ITEM_SLOTS, type ItemSlot } from '../../sim/content/wear-types.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { createGearReady, gearCompiler, type GearReady, type GearTwin } from './gear-ready.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';

const STEP = 1 / 60;

function wearing(bases: Partial<Record<ItemSlot, string>>): Equipment {
  const equipped: Equipment = { weapon: null, head: null, chest: null, hands: null, legs: null, feet: null, charm: null };
  for (const slot of ITEM_SLOTS) {
    const base: string | undefined = bases[slot];
    if (base !== undefined) equipped[slot] = { uid: 1, base, rarity: 'common', level: 1, affixes: [], ledger: null };
  }
  return equipped;
}

function pieces(equipped: Equipment): string[] {
  return ITEM_SLOTS.flatMap((slot: ItemSlot): string[] => (equipped[slot] === null ? [] : [equipped[slot].base]));
}

interface Bench {
  readonly gear: GearReady;
  readonly alive: Set<GearTwin>;
  readonly built: { count: number };
  readonly light: { now: string };
  readonly loaded: { value: boolean };
}

function bench(): Bench {
  const alive: Set<GearTwin> = new Set<GearTwin>();
  const built: { count: number } = { count: 0 };
  const light: { now: string } = { now: 'hall' };
  const loaded: { value: boolean } = { value: true };
  const build = (): GearTwin | null => {
    if (!loaded.value) return null;
    built.count += 1;
    const twin: GearTwin = { root: new Group(), dispose: (): void => void alive.delete(twin) };
    alive.add(twin);
    return twin;
  };
  const gear: GearReady = createGearReady({ slots: ITEM_SLOTS, pieces, build, compile: (): Promise<void> => new Promise<void>((): void => undefined), lighting: (): string => light.now }, wearing({}));
  return { gear, alive, built, light, loaded };
}

const AT_ONCE = (): Promise<void> => Promise.resolve();

void test('a helm prepared in the bag goes on in the first frame, and its stand-in is gone', async (): Promise<void> => {
  const { gear, alive, built } = bench();
  const helm: Equipment = wearing({ head: 'helm' });
  assert.equal(await gear.fitAhead(helm, AT_ONCE), true);
  assert.equal(alive.size, 0);
  assert.equal(gear.shown().head, null);
  assert.equal(gear.step(STEP, helm), true);
  assert.equal(built.count, 1);
});

void test('what was prepared in one light is prepared again in another, and is still known back in the first', async (): Promise<void> => {
  const { gear, built, light } = bench();
  const helm: Equipment = wearing({ head: 'helm' });
  await gear.fitAhead(helm, AT_ONCE);
  light.now = 'cave';
  gear.relight();
  assert.equal(gear.step(STEP, helm), false);
  gear.step(STEP, wearing({}));
  await gear.fitAhead(helm, AT_ONCE);
  assert.equal(built.count, 3);
  light.now = 'hall';
  gear.relight();
  assert.equal(await gear.fitAhead(helm, AT_ONCE), true);
  assert.equal(built.count, 3);
});

void test('gear whose light changes while it is prepared does not count as ready', async (): Promise<void> => {
  const { gear, alive, light } = bench();
  const helm: Equipment = wearing({ head: 'helm' });
  const lives: boolean[] = [];
  const fitted: boolean = await gear.fitAhead(helm, (_root: Object3D, live: () => boolean): Promise<void> => {
    lives.push(live());
    light.now = 'cave';
    lives.push(live());
    return Promise.resolve();
  });
  assert.equal(fitted, false);
  assert.deepEqual(lives, [true, false]);
  assert.equal(alive.size, 0);
  light.now = 'hall';
  assert.equal(gear.step(STEP, helm), false);
});

void test('gear that has not loaded yet, or cannot be prepared, is not taken for ready', async (): Promise<void> => {
  const { gear, alive, loaded } = bench();
  const helm: Equipment = wearing({ head: 'helm' });
  loaded.value = false;
  assert.equal(await gear.fitAhead(helm, AT_ONCE), false);
  loaded.value = true;
  await assert.rejects(gear.fitAhead(helm, (): Promise<void> => Promise.reject(new Error('lost'))));
  assert.equal(alive.size, 0);
  assert.equal(gear.step(STEP, helm), false);
});

void test('two new pieces are drawn for the first time in two frames, never in one', async (): Promise<void> => {
  const root: Group = new Group();
  root.add(new Mesh(undefined, new MeshStandardMaterial({ alphaTest: 0.5 })), new Mesh(undefined, new MeshStandardMaterial({ vertexColors: true })));
  let frame: number = 0;
  const drawnIn: number[] = [];
  const renderer: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (): void => void drawnIn.push(frame),
    strips: (): null => null,
    initTexture: (): void => undefined,
  };
  const pacer: FramePacer = {
    next: (): Promise<void> => {
      frame += 1;
      return Promise.resolve();
    },
    now: (): number => 0,
  };
  await gearCompiler(renderer, new PerspectiveCamera(), new Scene(), { build: pacer, draw: pacer, links: 2 })(root, new Group(), (): boolean => true);
  assert.equal(drawnIn.length, 2);
  assert.equal(new Set<number>(drawnIn).size, 2);
});
