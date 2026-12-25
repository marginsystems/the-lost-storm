import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type Object3D } from 'three';
import { ITEM_SLOTS } from '../../sim/content/wear-types.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { createGearReady, freshMeshes, GEAR_READY, gearCompiler, gearLooks, type GearModels, type GearReady, type GearTwin, type WornModel } from './gear-ready.ts';
import type { FramePacer } from './paced-work.ts';
import { markSeeThrough } from './see-through.ts';
import type { ShaderCompiler } from './warm-up.ts';

const STEP = 1 / 60;

function wearing(bases: Partial<Record<keyof Equipment, string>>): Equipment {
  const equipped: Equipment = { weapon: null, head: null, chest: null, hands: null, legs: null, feet: null, charm: null };
  for (const slot of ITEM_SLOTS) {
    const base: string | undefined = bases[slot];
    if (base !== undefined) equipped[slot] = { uid: 1, base, rarity: 'common', level: 1, affixes: [], ledger: null };
  }
  return equipped;
}

interface Bench {
  readonly gear: GearReady;
  readonly built: string[];
  readonly alive: Set<GearTwin>;
  readonly finish: (() => void)[];
  readonly loaded: { value: boolean };
}

function pieces(equipped: Equipment): string[] {
  return ITEM_SLOTS.flatMap((slot): string[] => (equipped[slot] === null ? [] : [equipped[slot].base]));
}

function bench(worn: Equipment): Bench {
  const built: string[] = [];
  const alive: Set<GearTwin> = new Set<GearTwin>();
  const finish: (() => void)[] = [];
  const loaded: { value: boolean } = { value: true };
  const gear: GearReady = createGearReady(
    {
      slots: ITEM_SLOTS,
      pieces,
      build: (equipped: Equipment): GearTwin | null => {
        if (!loaded.value) return null;
        built.push(pieces(equipped).join('+'));
        const twin: GearTwin = { root: new Group(), dispose: (): void => void alive.delete(twin) };
        alive.add(twin);
        return twin;
      },
      compile: (): Promise<void> => new Promise<void>((resolve: () => void): void => void finish.push(resolve)),
      lighting: (): string => 'day',
    },
    worn,
  );
  return { gear, built, alive, finish, loaded };
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

void test('new gear is shown once its shaders are ready, and the old gear until then', async (): Promise<void> => {
  const { gear, alive, finish } = bench(wearing({ weapon: 'sword' }));
  const next: Equipment = wearing({ weapon: 'staff' });
  assert.equal(gear.step(STEP, next), false);
  assert.equal(gear.step(STEP, next), false);
  assert.equal(gear.shown().weapon?.base, 'sword');
  assert.equal(finish.length, 1);
  finish[0]?.();
  await settle();
  assert.equal(gear.step(STEP, next), true);
  assert.equal(gear.shown().weapon?.base, 'staff');
  assert.equal(alive.size, 1);
  assert.equal(gear.step(STEP, next), false);
  assert.equal(alive.size, 0);
});

void test('gear already seen in this light goes on at once', async (): Promise<void> => {
  const { gear, built, finish } = bench(wearing({ weapon: 'sword' }));
  gear.step(STEP, wearing({ weapon: 'staff' }));
  finish[0]?.();
  await settle();
  gear.step(STEP, wearing({ weapon: 'staff' }));
  assert.equal(gear.step(STEP, wearing({ weapon: 'sword' })), true);
  assert.deepEqual(built, ['staff']);
  gear.relight();
  assert.equal(gear.step(STEP, wearing({ weapon: 'staff' })), false);
  assert.deepEqual(built, ['staff', 'staff']);
});

void test('a change of mind drops the first fitting, and taking it back off keeps the old gear', (): void => {
  const { gear, built, alive } = bench(wearing({ weapon: 'sword' }));
  gear.step(STEP, wearing({ weapon: 'staff' }));
  gear.step(STEP, wearing({ weapon: 'maul' }));
  assert.deepEqual(built, ['staff', 'maul']);
  assert.equal(alive.size, 1);
  assert.equal(gear.step(STEP, wearing({ weapon: 'sword' })), false);
  assert.equal(alive.size, 0);
});

void test('gear is never held back longer than the limit, even when its model has not loaded', (): void => {
  for (const loaded of [true, false]) {
    const made: Bench = bench(wearing({}));
    made.loaded.value = loaded;
    const next: Equipment = wearing({ head: 'helm' });
    let steps: number = 1;
    while (!made.gear.step(STEP, next)) steps += 1;
    assert.ok(Math.abs(steps * STEP - GEAR_READY.longestHold) <= STEP * 2);
    assert.equal(made.gear.shown().head?.base, 'helm');
    assert.equal(made.gear.step(STEP, wearing({})), true);
    made.loaded.value = true;
    assert.equal(made.gear.step(STEP, next), false);
    assert.equal(made.built.length, loaded ? 2 : 1);
  }
});

void test('a changed item table does not reach the shown gear by itself', (): void => {
  const worn: Equipment = wearing({ weapon: 'sword' });
  const { gear } = bench(worn);
  worn.weapon = null;
  assert.equal(gear.shown().weapon?.base, 'sword');
});

void test('two pieces that look alike to the renderer need one fitting, and an unloaded one always needs its own', (): void => {
  const library: GearModels = {
    wearables: new Map<string, WornModel>([
      ['man/iron_helm', { def: { region: 'head' }, drawn: [new Mesh(undefined, new MeshStandardMaterial())] }],
      ['man/steel_helm', { def: { region: 'head' }, drawn: [new Mesh(undefined, new MeshStandardMaterial())] }],
      ['man/iron_vest', { def: { region: 'chest' }, drawn: [new Mesh(undefined, new MeshStandardMaterial())] }],
      ['man/lit_helm', { def: { region: 'head' }, finish: 'armour', drawn: [new Mesh(undefined, new MeshStandardMaterial())] }],
      ['man/painted_helm', { def: { region: 'head', pieceTints: { Band: '#aa8855' } }, drawn: [new Mesh(undefined, new MeshStandardMaterial())] }],
      ['man/glass_helm', { def: { region: 'head' }, drawn: [new Mesh(undefined, new MeshStandardMaterial({ alphaTest: 0.5 }))] }],
    ]),
    attachments: new Map([['staff', { template: new Group().add(new Mesh(undefined, new MeshStandardMaterial())) }]]),
  };
  const looks = (id: string): string[] => gearLooks(library, 'man', { wearables: [id], held: [] });
  assert.deepEqual(looks('iron_helm'), looks('steel_helm'));
  assert.notDeepEqual(looks('iron_helm'), looks('glass_helm'));
  for (const other of ['iron_vest', 'lit_helm', 'painted_helm']) assert.notDeepEqual(looks('iron_helm'), looks(other));
  assert.deepEqual(looks('lost_helm'), ['unloaded lost_helm']);
  assert.notDeepEqual(gearLooks(library, 'man', { wearables: [], held: ['staff'] }), looks('iron_helm'));
});

void test('only meshes that look unlike anything worn are compiled', (): void => {
  const plain: Mesh = new Mesh(undefined, new MeshStandardMaterial());
  const known: Group = new Group();
  known.add(plain);
  const root: Group = new Group();
  const glass: Mesh = new Mesh(undefined, new MeshStandardMaterial({ alphaTest: 0.5 }));
  root.add(new Mesh(undefined, new MeshStandardMaterial()), glass);
  assert.deepEqual(freshMeshes(root, known), [glass]);
});

void test('both looks of a piece are built and drawn once out of sight, and it ends opaque', async (): Promise<void> => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  markSeeThrough(material);
  const root: Group = new Group();
  root.add(new Mesh(undefined, material));
  const compiled: boolean[] = [];
  const drawn: boolean[] = [];
  const renderer: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => {
      compiled.push(material.transparent);
      return Promise.resolve(target);
    },
    drawOnce: (): void => void drawn.push(material.transparent),
    strips: (): null => null,
    initTexture: (): void => undefined,
  };
  const pacer: FramePacer = { next: (): Promise<void> => Promise.resolve(), now: (): number => 0 };
  await gearCompiler(renderer, new PerspectiveCamera(), new Scene(), { build: pacer, draw: pacer, links: 1 })(root, new Group(), (): boolean => true);
  assert.equal(compiled.length, 2);
  assert.deepEqual(new Set<boolean>(compiled), new Set<boolean>([true, false]));
  assert.equal(drawn.length, 2);
  assert.deepEqual(new Set<boolean>(drawn), new Set<boolean>([true, false]));
  assert.equal(material.transparent, false);
});
