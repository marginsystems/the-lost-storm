import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Content, RigDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { arena, ARENA_CENTRE, ARENA_CONTENT, place } from '../../test/arena-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { configureRenderBudget, QUALITY_TIERS, renderBudget } from '../mobile/quality.ts';
import { raiseBodies } from './body-raise.ts';
import type { LoadedRig } from './character-loader.ts';
import { createMonsterRange, MONSTER_RANGE, type MonsterRange } from './monster-range.ts';
import { createMonsterRoster, type MonsterEntry, type MonsterRoster } from './monster-roster.ts';
import { createMonsterTints, type MonsterTints } from './monster-tints.ts';
import { cameraSight, SIGHT, type Sight } from './sight.ts';

const PACER = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
const BARE: Content = {
  ...ARENA_CONTENT,
  baseLayers: new Map(),
  monsters: new Map([...ARENA_CONTENT.monsters].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
};

function phone(t: TestContext): void {
  const previous = renderBudget();
  t.after((): void => configureRenderBudget(previous));
  configureRenderBudget(QUALITY_TIERS.mobile);
}

void test('entry on a phone raises nearby enemies and active threats without cloning a whole cave', async (t: TestContext): Promise<void> => {
  phone(t);
  const world: World = worldIn(ARENA_CONTENT, 'under_hall', 7);
  const [near, fighting] = world.monsters;
  assert.ok(near !== undefined && fighting !== undefined && world.monsters.length > 100);
  near.pos = { ...world.player.pos };
  fighting.pos = { x: world.player.pos.x + MONSTER_RANGE.arrival * 2, z: world.player.pos.z };
  fighting.aggro = true;
  const raised: MonsterState[] = [];
  await raiseBodies(world, { body: (monster: MonsterState): null => {
    raised.push(monster);
    return null;
  }, pacer: PACER, live: (): boolean => true });
  assert.ok(raised.includes(near) && raised.includes(fighting));
  assert.ok(raised.length < world.monsters.length / 2);
});

function rosterOf(world: World, monster: MonsterState): MonsterRoster {
  const def: RigDef = must(world.content.rigs.get(monster.def.rig), 'rig');
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  const rig: LoadedRig = { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  return createMonsterRoster(new Scene(), { rigs: new Map([[def.id, rig]]), wearables: new Map(), attachments: new Map() }, world.content, false, PACER, {
    heroRigId: (): string => def.id,
    unloaded: (): string[] => [],
    stillMissing: (): void => assert.fail('missing gear'),
  });
}

void test('a camera cut brings the whole pack into view in one frame and returns distant idle bodies to the pool', (t: TestContext): void => {
  phone(t);
  for (const aspect of [2.2, 1 / 2.2]) {
    const world: World = arena(5, BARE);
    const pack: MonsterState[] = Array.from({ length: 4 }, (): MonsterState => place(world, 'mended', ARENA_CENTRE));
    const first: MonsterState = must(pack[0], 'first');
    for (const monster of pack) monster.aggro = false;
    const roster: MonsterRoster = rosterOf(world, first);
    const camera: PerspectiveCamera = new PerspectiveCamera(40, aspect, 1, 220);
    const sight: Sight = cameraSight(camera);
    const range: MonsterRange = createMonsterRange(roster, sight, createMonsterTints());
    const frame = (offset: number, firstFrame: boolean): (MonsterEntry | null)[] => {
      const x: number = ARENA_CENTRE.x + offset;
      camera.position.set(x + 10, 14, ARENA_CENTRE.z + 10);
      camera.lookAt(x, 0, ARENA_CENTRE.z);
      sight.refresh();
      range.begin(world, !firstFrame);
      return pack.map((monster: MonsterState): MonsterEntry | null => range.entryFor(world, monster, firstFrame, 0));
    };
    assert.ok(frame(200, true).every((entry): boolean => entry === null));
    const visible = frame(0, false);
    assert.ok(visible.every((entry): boolean => entry?.placed === true));
    const views = new Set(visible.map((entry) => entry?.view));
    first.aggro = true;
    const back = frame(200, false);
    assert.equal(back[0], visible[0]);
    assert.ok(back.slice(1).every((entry): boolean => entry === null));
    assert.ok(frame(0, false).every((entry): boolean => entry !== null && views.has(entry.view)));
    assert.deepEqual(world.monsters, pack);
  }
});

void test('preparing outside the view is paced but never holds up a visible arrival or a fresh summon', (t: TestContext): void => {
  phone(t);
  const world: World = arena(6, BARE);
  const first: MonsterState = place(world, 'mended', ARENA_CENTRE);
  const second: MonsterState = place(world, 'mended', ARENA_CENTRE);
  first.aggro = second.aggro = false;
  const roster: MonsterRoster = rosterOf(world, first);
  let visible: boolean = false;
  const sight: Sight = { refresh: (): void => undefined, sees: (_x: number, y: number, _z: number, radius: number): boolean => visible || radius > y * 2 * SIGHT.drawReach };
  const range: MonsterRange = createMonsterRange(roster, sight, createMonsterTints());
  range.begin(world, false);
  assert.equal(range.entryFor(world, first, true, 0)?.placed, true);
  assert.equal(range.entryFor(world, second, true, 0), null);
  visible = true;
  assert.equal(range.entryFor(world, second, true, 0)?.placed, true);
  const arrived: MonsterState = place(world, 'mended', ARENA_CENTRE);
  arrived.spawnTime = 0.5;
  arrived.aggro = false;
  visible = false;
  range.begin(world, true);
  const ahead: MonsterState = place(world, 'mended', ARENA_CENTRE);
  ahead.aggro = false;
  assert.ok(range.entryFor(world, ahead, false, 0));
  assert.equal(range.entryFor(world, arrived, false, 0)?.placed, false);
});

void test('the draw range covers the taller model before the private rig has been chosen', (t: TestContext): void => {
  phone(t);
  const def: RigDef = must(BARE.rigs.get('mended'), 'rig');
  const body = must(def.private, 'private body');
  const tall: RigDef = { ...def, private: { ...body, height: 5, scale: 2, lift: 2 } };
  const world: World = arena(6, { ...BARE, rigs: new Map(BARE.rigs).set(def.id, tall) });
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  monster.aggro = false;
  const sight: Sight = { refresh: (): void => undefined, sees: (_x: number, y: number, _z: number, radius: number): boolean => y >= 6 && radius >= 12 * SIGHT.drawReach };
  const range: MonsterRange = createMonsterRange(rosterOf(world, monster), sight, createMonsterTints());
  range.begin(world, false);
  assert.ok(range.entryFor(world, monster, true, 0));
});

void test('a faded enemy leaving the camera after a respawn hands an opaque body to the next enemy', (t: TestContext): void => {
  phone(t);
  const world: World = arena(6, BARE);
  const first: MonsterState = place(world, 'mended', ARENA_CENTRE);
  const next: MonsterState = place(world, 'mended', ARENA_CENTRE);
  first.aggro = next.aggro = false;
  const tints: MonsterTints = createMonsterTints();
  let visible: boolean = true;
  const range: MonsterRange = createMonsterRange(rosterOf(world, first), { refresh: (): void => undefined, sees: (): boolean => visible }, tints);
  range.begin(world, false);
  const entry: MonsterEntry = must(range.entryFor(world, first, true, 0), 'first enemy');
  const mesh = entry.view.rig.model.children[0];
  assert.ok(mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial);
  const material: MeshStandardMaterial = mesh.material;
  world.player.alive = false;
  world.player.pos = { x: first.pos.x - 1, z: first.pos.z - 1 };
  for (let frame: number = 0; frame < 30; frame++) tints.shade(world, first, entry.view.rig, 1 / 30);
  assert.ok(material.opacity < 0.5 && !material.depthWrite);
  world.player.alive = true;
  visible = false;
  range.begin(world, true);
  assert.equal(range.entryFor(world, first, false, 0), null);
  visible = true;
  const other: MonsterEntry = must(range.entryFor(world, next, false, 0), 'reused body');
  assert.equal(other.view, entry.view);
  assert.equal(material.opacity, 1);
  assert.equal(material.depthWrite, true);
  const restored: MonsterEntry = must(range.entryFor(world, first, false, 0), 'original enemy');
  const fade = t.mock.method(restored.view.rig, 'setFade');
  tints.shade(world, first, restored.view.rig, 1 / 30);
  assert.equal(fade.mock.callCount(), 0);
});
