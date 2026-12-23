import type { MomentEcho } from '../../sim/content/moment-types.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { adoptWorld } from '../../sim/world/adopt.ts';
import { createWorld } from '../../sim/world/create.ts';
import { npcAt } from '../../sim/world/dialogue.ts';
import { echoMonsters, forceStrike, wakeMoment } from '../../sim/world/moments.ts';
import { spawnPackNear } from '../../sim/world/monsters.ts';
import type { NpcState } from '../../sim/world/npc-types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { enterZone } from '../../sim/world/zones.ts';
import { heroRig } from '../../sim/hero.ts';
import { standHeight } from '../../sim/nav/climb.ts';
import { must, worldIn } from '../../test/support.ts';
import { ACTOR } from './actor-view.ts';
import type { Actors } from './actors.ts';
import { createActors } from './actors.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import type { FramePacer } from './paced-work.ts';

const DT: number = 1 / 60;

interface Stage {
  readonly world: World;
  readonly scene: Scene;
  readonly actors: Actors;
  readonly rigs: Map<string, LoadedRig>;
  readonly late: ReadonlyMap<string, LoadedRig>;
}

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function bare(content: Content): Content {
  return {
    ...content,
    baseLayers: new Map(),
    npcs: new Map([...content.npcs].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
    monsters: new Map([...content.monsters].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
  };
}

function stageIn(t: TestContext, world: World, missing: readonly string[] = []): Stage {
  const previous: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { location: { search: '' } }, configurable: true });
  t.after((): void => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', previous);
  });
  t.mock.method(console, 'warn', (): void => undefined);
  const all: Map<string, LoadedRig> = new Map([...world.content.rigs].map(([id, def]): [string, LoadedRig] => [id, loaded(def)]));
  const rigs: Map<string, LoadedRig> = new Map([...all].filter(([id]): boolean => !missing.includes(id)));
  const library: CharacterLibrary = { rigs, wearables: new Map(), attachments: new Map() };
  const pacer: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
  const scene: Scene = new Scene();
  return { world, scene, actors: createActors(scene, library, world, false, undefined, null, pacer), rigs, late: all };
}

function bodyAt(stage: Stage, actor: NpcState | MonsterState): Object3D | null {
  const found: Object3D | undefined = stage.scene.children.find((child: Object3D): boolean => child.type === 'Group' && child !== stage.actors.hero() && Math.hypot(child.position.x - actor.pos.x, child.position.z - actor.pos.z) < 0.01);
  return found ?? null;
}

function floorOf(world: World, actor: NpcState | MonsterState): number {
  return standHeight(world.zone, world.content.props, actor.pos.x, actor.pos.z);
}

function assertStands(stage: Stage, actor: NpcState | MonsterState): void {
  const body: Object3D = must(bodyAt(stage, actor), `body of ${actor.def.id}`);
  assert.ok(body.position.y >= floorOf(stage.world, actor) - 1e-6, `${actor.def.id} is ${(floorOf(stage.world, actor) - body.position.y).toFixed(2)} m under the floor`);
  assert.ok(Math.abs(body.scale.y - actor.def.scale) < 1e-6, `${actor.def.id} is drawn at ${(body.scale.y / actor.def.scale).toFixed(2)} of its size`);
}

function opacityOf(body: Object3D): number {
  const opacities: number[] = [];
  body.traverse((part: Object3D): void => {
    if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) opacities.push(part.material.opacity);
  });
  return must(opacities[0], 'a drawn part');
}

void test('Hideout residents whose bodies load behind the veil stand in place from the first frame', (t: TestContext): void => {
  const world: World = worldIn(bare(loadContent()), 'hideout', 1);
  assert.ok(world.npcs.length >= 5);
  const hero: string = heroRig(world.content, world.player.hero);
  const stage: Stage = stageIn(t, world, [...new Set(world.npcs.map((npc: NpcState): string => npc.def.rig))].filter((id: string): boolean => id !== hero));
  stage.actors.sync(0, world, null);
  for (const [id, rig] of stage.late) stage.rigs.set(id, rig);
  for (const dt of [0, 0, DT, DT]) {
    stage.actors.sync(dt, world, null);
    for (const npc of world.npcs) {
      assertStands(stage, npc);
      assert.equal(opacityOf(must(bodyAt(stage, npc), npc.def.id)), 1);
    }
  }
});

void test('loading a character from the lobby in the zone already shown leaves its people standing', async (t: TestContext): Promise<void> => {
  const content: Content = bare(loadContent());
  const world: World = createWorld(content, { seed: 7, save: null });
  enterZone(world, must(content.zones.get('hideout'), 'hideout'), { type: 'start' });
  const stage: Stage = stageIn(t, world);
  stage.actors.sync(0, world, null);
  const before: ReadonlySet<number> = new Set(world.npcs.map((npc: NpcState): number => npc.id));
  const { zone } = world;
  adoptWorld(world, { now: 0, seed: 8, save: null });
  enterZone(world, zone, { type: 'start' });
  assert.ok(world.npcs.every((npc: NpcState): boolean => !before.has(npc.id)));
  await stage.actors.raise(world);
  for (let frame: number = 0; frame < 3; frame += 1) {
    stage.actors.sync(DT, world, null);
    for (const npc of world.npcs) {
      assertStands(stage, npc);
      assert.equal(opacityOf(must(bodyAt(stage, npc), npc.def.id)), 1);
    }
  }
});

void test('someone who arrives or leaves during play fades in place at full size', (t: TestContext): void => {
  const world: World = worldIn(bare(loadContent()), 'hideout', 1);
  const stage: Stage = stageIn(t, world);
  const guest: NpcState = must(world.npcs[0], 'a resident');
  const others: NpcState[] = world.npcs.slice(1);
  world.npcs = others;
  stage.actors.sync(DT, world, null);
  const fade = (toward: 1 | -1, from: number): void => {
    let last: number = from;
    for (let elapsed: number = 0; elapsed < 2; elapsed += DT) {
      stage.actors.sync(DT, world, null);
      const body: Object3D | null = bodyAt(stage, guest);
      if (body === null) {
        assert.equal(toward, -1);
        last = 0;
        continue;
      }
      assertStands(stage, guest);
      const next: number = opacityOf(body);
      assert.ok((next - last) * toward >= 0);
      assert.ok(Math.abs(next - last) < 0.1, `opacity jumped from ${last} to ${next}`);
      last = next;
    }
    assert.equal(last, toward === 1 ? 1 : 0);
  };
  world.npcs = [guest, ...others];
  fade(1, 0);
  world.npcs = others;
  stage.actors.sync(DT, world, null);
  stage.actors.sync(0, world, null);
  fade(-1, opacityOf(must(bodyAt(stage, guest), 'the body of someone leaving while the clock is stopped')));
  assert.equal(bodyAt(stage, guest), null);
});

void test('monsters placed with a zone stand there and one summoned in play still rises', async (t: TestContext): Promise<void> => {
  const world: World = worldIn(bare(loadContent()), 'under_hall', 1);
  const placed: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.spawnTime > 0 && world.content.rigs.get(monster.def.rig)?.lift === 0), 'a placed monster');
  world.monsters = [placed];
  const stage: Stage = stageIn(t, world);
  await stage.actors.raise(world);
  for (const dt of [0, DT]) {
    stage.actors.sync(dt, world, null);
    assertStands(stage, placed);
  }
  const summoned: MonsterState = must(spawnPackNear(world, placed.def.id, 1, { x: placed.pos.x + 4, z: placed.pos.z })[0], 'a summoned monster');
  stage.actors.sync(DT, world, null);
  const body: Object3D = must(bodyAt(stage, summoned), 'its body');
  assert.ok(Math.abs(floorOf(world, summoned) - ACTOR.riseDepth - body.position.y) < 1e-6);
});

void test('the Hideout residents in the shader survey are the bodies shown on arrival', async (t: TestContext): Promise<void> => {
  const world: World = worldIn(bare(loadContent()), 'hideout', 1);
  const stage: Stage = stageIn(t, world);
  const awaited: Object3D[] = await stage.actors.prepareZone(world);
  assert.ok(awaited.every((root: Object3D): boolean => root.parent === null));
  const residents: Object3D[] = world.npcs.map((npc: NpcState): Object3D => must(bodyAt(stage, npc), npc.def.id));
  assert.ok(residents.length >= 5);
  stage.actors.sync(0, world, null);
  for (const [index, npc] of world.npcs.entries()) assert.equal(bodyAt(stage, npc), residents[index]);
});

void test('the Warden who steps into the first fight is made ready before it and is the body that arrives', async (t: TestContext): Promise<void> => {
  const world: World = worldIn(bare(loadContent()), 'hall_of_time', 2);
  const stage: Stage = stageIn(t, world);
  const prepared: Object3D[] = await stage.actors.prepareZone(world);
  const warden: NpcState = must(npcAt(world, { npc: 'warden_guide', x: world.player.pos.x + 2, z: world.player.pos.z, facingDegrees: 0, when: [], leave: 0 }), 'the Warden');
  world.npcs = [warden];
  stage.actors.sync(0, world, null);
  stage.actors.sync(DT, world, null);
  assert.equal(prepared.filter((root: Object3D): boolean => root.parent === stage.scene && root === bodyAt(stage, warden)).length, 1);
});

void test('the first fire wakes separate prepared combat bodies without rebuilding the three Echoes', async (t: TestContext): Promise<void> => {
  const source: Content = bare(loadContent());
  const defs = new Map(source.moments.defs);
  const fire = must(defs.get('first_fire'), 'first fire');
  defs.set(fire.id, { ...fire, echoes: fire.echoes.map((entry: MomentEcho): MomentEcho => ({ ...entry, look: entry.look === null ? null : { ...entry.look, gear: [], wear: [] } })) });
  const world: World = worldIn({ ...source, moments: { ...source.moments, defs } }, 'hall_of_time', 2);
  world.player.flags['warden_met'] = 'met';
  const stage: Stage = stageIn(t, world);
  const prepared: Object3D[] = await stage.actors.prepareZone(world);
  assert.equal(new Set(prepared).size, 3);
  assert.ok(prepared.every((root: Object3D): boolean => root.parent === null));
  const moment = must(forceStrike(world, world.player.pos, fire.id), 'moment');
  wakeMoment(world, moment, true);
  stage.actors.sync(0, world, null);
  assert.equal(echoMonsters(world, moment).length, 3);
  for (const body of prepared) assert.ok(body.parent === stage.scene);
});
