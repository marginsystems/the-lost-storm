import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import { cast, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { CompanyBodies, CompanyBody } from './company-bodies.ts';
import { companyOnBar, createCompanyBodies } from './company-bodies.ts';
import { minionRig } from './company-wear.ts';
import type { MinionFigure } from './minion-body.ts';

interface Made extends CompanyBody {
  readonly member: number;
  readonly headings: number[];
  gone: boolean;
}

interface Bench {
  readonly world: World;
  readonly bodies: CompanyBodies<Made>;
  readonly made: Made[];
  readonly warmed: Object3D[];
  readonly dressings: number[];
  frames: number;
  loaded: boolean;
  rigs: boolean;
}

function bench(bar: readonly string[] = ['echo_company']): Bench {
  const world: World = shapeArena([...bar]);
  const made: Made[] = [];
  const warmed: Object3D[] = [];
  const dressings: number[] = [];
  const state: Bench = {
    world,
    made,
    warmed,
    dressings,
    frames: 0,
    loaded: true,
    rigs: true,
    bodies: createCompanyBodies<Made>({
      make(current: World, figure: MinionFigure): Made | null {
        if (!state.rigs) return null;
        const body: Made = {
          member: figure.member,
          headings: [],
          gone: false,
          dressed: state.loaded,
          view: {
            rig: { def: { id: minionRig(current.content, current, figure) }, root: new Object3D(), setOpacity: (): void => {} },
            face: (heading: number): void => void body.headings.push(heading),
            dispose: (): void => {
              body.gone = true;
            },
          },
        };
        made.push(body);
        return body;
      },
      dress(_current: World, figure: MinionFigure): boolean {
        if (state.loaded) dressings.push(figure.member);
        return state.loaded;
      },
      pacer: {
        now: (): number => 0,
        next: (): Promise<void> => {
          state.frames += 1;
          return Promise.resolve();
        },
      },
      warm: (roots: readonly Object3D[]): Promise<void> => {
        warmed.push(...roots);
        return Promise.resolve();
      },
      warn: (text: string): void => assert.fail(text),
    }),
  };
  return state;
}

async function settled(turns: number = 40): Promise<void> {
  if (turns === 0) return;
  await Promise.resolve();
  await settled(turns - 1);
}

function summoned(world: World): readonly MinionState[] {
  world.player.mana = world.player.stats.maxMana;
  cast(world, 0, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === 0; waited += SHAPE_DT) run(world, SHAPE_DT);
  assert.ok(world.minions.length > 0);
  return world.minions;
}

void test('a hero with Echoes on the bar is given one figure for each of them, and any other hero none', (): void => {
  assert.deepEqual(companyOnBar(bench().world).map((figure: MinionFigure): number => figure.member), [0, 1, 2, 3]);
  assert.deepEqual(companyOnBar(bench(['cleave']).world), []);
});

void test('the bodies are built one a frame before the summon, and the summon takes them instead of building its own', async (): Promise<void> => {
  const state: Bench = bench();
  const { world, bodies, made } = state;
  const roots: readonly Object3D[] = await bodies.prepare(world);
  assert.equal(made.length, 4);
  assert.deepEqual(roots, made.map((body: Made): Object3D => body.view.rig.root));
  assert.equal(state.frames, made.length - 1);
  for (const minion of summoned(world)) {
    const body: Made = must(bodies.take(world, minion), 'prepared body');
    assert.equal(body.member, minion.member);
    assert.deepEqual(body.headings, [minion.facing]);
    assert.equal(bodies.take(world, minion), null);
  }
  assert.equal(made.length, 4);
});

void test('bodies still waiting are kept for the next zone, not built again', async (): Promise<void> => {
  const { world, bodies, made } = bench();
  const first: readonly Object3D[] = await bodies.prepare(world);
  assert.deepEqual(await bodies.prepare(world), first);
  assert.equal(made.length, 4);
});

void test('Echoes put on the bar in play are built and warmed once, and not again while they stand', async (): Promise<void> => {
  const { world, bodies, made, warmed } = bench();
  bodies.watch(world);
  bodies.watch(world);
  await settled();
  bodies.watch(world);
  await settled();
  assert.equal(made.length, 4);
  assert.deepEqual(warmed, made.map((body: Made): Object3D => body.view.rig.root));
  for (const minion of summoned(world)) bodies.take(world, minion);
  bodies.watch(world);
  await settled();
  assert.equal(made.length, 4);
  world.minions.length = 0;
  bodies.watch(world);
  await settled();
  assert.equal(made.length, 8);
});

void test('a waiting Echo is dressed once its gear has loaded, one a frame, and warmed again', async (): Promise<void> => {
  const state: Bench = bench();
  state.loaded = false;
  await state.bodies.prepare(state.world);
  state.bodies.watch(state.world);
  assert.deepEqual(state.dressings, []);
  state.loaded = true;
  for (let frame: number = 1; frame <= 5; frame += 1) {
    state.bodies.watch(state.world);
    assert.equal(state.dressings.length, Math.min(4, frame));
  }
  await settled();
  assert.equal(state.warmed.length, 4);
});

void test('only an Echo whose gear changed is dressed again', async (): Promise<void> => {
  const { world, bodies, dressings } = bench();
  await bodies.prepare(world);
  bodies.changed();
  bodies.watch(world);
  assert.deepEqual(dressings, []);
  must(world.player.company[2], 'third Echo').gear.head = { uid: 1, base: 'iron_helm', rarity: 'common', level: 1, affixes: [], ledger: null };
  bodies.changed();
  bodies.watch(world);
  bodies.watch(world);
  assert.deepEqual(dressings, [2]);
});

void test('taking Echoes off the bar lets their bodies go with the next zone', async (): Promise<void> => {
  const { world, bodies, made } = bench();
  await bodies.prepare(world);
  world.player.skills = world.player.skills.map((): null => null);
  assert.deepEqual(await bodies.prepare(world), []);
  assert.ok(made.every((body: Made): boolean => body.gone));
});

void test('taking Echoes off the bar in play lets their bodies go one a frame, and putting them back builds them again', async (): Promise<void> => {
  const { world, bodies, made } = bench();
  await bodies.prepare(world);
  const bar: World['player']['skills'] = world.player.skills;
  world.player.skills = bar.map((): null => null);
  for (let frame: number = 1; frame <= 5; frame += 1) {
    bodies.watch(world);
    assert.equal(made.filter((body: Made): boolean => body.gone).length, Math.min(4, frame));
  }
  world.player.skills = bar;
  bodies.watch(world);
  await settled();
  assert.equal(made.length, 8);
  assert.ok(made.slice(4).every((body: Made): boolean => !body.gone));
});

void test('a call that brings fewer Echoes lets the spare bodies go and keeps the rest', async (): Promise<void> => {
  const { world, bodies, made } = bench();
  await bodies.prepare(world);
  world.player.skills = world.player.skills.map((skill: SkillDef | null): SkillDef | null => (skill?.delivery.type === 'summon' ? { ...skill, delivery: { ...skill.delivery, count: 2 } } : skill));
  bodies.watch(world);
  bodies.watch(world);
  await settled();
  assert.equal(made.length, 4);
  assert.deepEqual(made.filter((body: Made): boolean => !body.gone).map((body: Made): number => body.member), [0, 1]);
});

void test('Echoes whose bodies had not loaded yet are built once they have', async (): Promise<void> => {
  const state: Bench = bench();
  const { world, bodies, made } = state;
  state.rigs = false;
  assert.deepEqual(await bodies.prepare(world), []);
  state.rigs = true;
  for (let frame: number = 0; frame < 60; frame += 1) bodies.watch(world);
  await settled();
  assert.deepEqual(made.map((body: Made): number => body.member), [0, 1, 2, 3]);
});

void test('a body made for one summon is never handed to another', async (): Promise<void> => {
  const { world, bodies, made } = bench();
  await bodies.prepare(world);
  const [first]: readonly MinionState[] = summoned(world);
  const other: MinionState = { ...must(first, 'an Echo'), def: { ...must(first, 'an Echo').def } };
  assert.equal(bodies.take(world, other), null);
  assert.equal(must(made[other.member], 'its body').gone, true);
});
