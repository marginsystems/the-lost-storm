import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, Scene, ShaderMaterial, Vector4 } from 'three';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import { stepEncounters } from '../../sim/world/encounters.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { WAKE_ARCH, wakeArchLeft } from '../opening/wake-reveal.ts';
import { MIST } from './mist-field.ts';
import { createMistLamps } from './mist-lamps.ts';
import { glimpseUniforms } from './void-glimpse.ts';
import type { VoidGlimpses } from './void-glimpse.ts';
import { buildVoidView, VOID_VIEW } from './void-view.ts';
import type { ViewFocus, ZoneView } from './zone-view.ts';

interface Sighting {
  readonly set: number;
  readonly distance: number;
  readonly walked: number;
}

function walkingGlimpses(arrival: 'new' | 'ashore' | 'return' | 'act-two' | 'journal-owned' | 'journal-ahead' | 'other-find'): Sighting[] {
  const world: World = createWorld(loadContent(), { seed: 1, save: null, opening: true });
  const rules = must(world.zone.void, 'opening mist');
  assert.equal(rules.encounters[0]?.id, 'journal');
  const sets = rules.glimpses;
  assert.equal(sets[0]?.pieces[0]?.prop, 'shore_arch_broken');
  const seen: Sighting[] = [];
  const group: Group = new Group();
  const start: number = world.player.pos.x;
  const glimpses: VoidGlimpses = {
    group, uniforms: glimpseUniforms(world.zone.floorHeight), count: sets.length, ready: Promise.resolve(),
    show(set: number): void {
      seen.push({ set, distance: Math.hypot(group.position.x - world.player.pos.x, group.position.z - world.player.pos.z), walked: world.player.pos.x - start });
    },
    dispose(): void {},
  };
  const view: ZoneView = buildVoidView(world.zone, 'mobile', null, glimpses, createMistLamps(new Scene()));
  const focus: ViewFocus = { look: null, figure: { height: 2, reach: 0.5, span: null }, flash: 0 };
  if (arrival === 'return') world.wake = null;
  if (arrival === 'ashore') world.shore = { at: { x: start + 10, z: world.player.pos.z }, facing: { x: 1, z: 0 }, returned: false };
  if (arrival === 'act-two') world.player.flags['next_count'] = 'flashed';
  if (arrival === 'journal-owned') world.player.flags['first_choice'] = 'took_journal';
  try {
    view.update(0, 0.1, world, focus);
    world.wake = null;
    if (arrival === 'journal-ahead') {
      const journal = must(rules.encounters[0], 'journal');
      stepEncounters(world, rules, journal.after, 0.1);
      must(world.ground[0], 'journal on the ground').pos = { x: start + 60, z: world.player.pos.z };
    }
    if (arrival === 'other-find') {
      const pos = { x: start + 80, z: world.player.pos.z };
      const item = must(makeItem(world, 1, 'worn_crossbow', 'common', { kind: 'find', find: 'crossbow', zone: world.zone.id }), 'marked crossbow');
      world.ground.push({ id: world.nextId++, pos, from: pos, find: 'crossbow', kept: false, age: 0, content: { kind: 'item', item } });
    }
    for (let tick: number = 1; tick < 300 && seen.length < 2; tick += 1) {
      world.player.pos.x += world.player.stats.moveSpeed * 0.1;
      if (arrival === 'other-find' && world.ground.length > 0 && world.player.pos.x >= start + 80) {
        assert.equal(seen.length, 0);
        world.ground = [];
      }
      view.update(tick * 0.1, 0.1, world, focus);
    }
    return seen;
  } finally {
    view.dispose();
  }
}

void test('before the shore stands a walking gust shows only distant ruins, and once it stands no ghost ruins are laid over it', (): void => {
  const [first] = walkingGlimpses('new');
  assert.ok(first !== undefined);
  assert.ok(Math.abs(first.distance - MIST.gustReach * VOID_VIEW.glimpseShare) < 1e-6);
  assert.deepEqual(walkingGlimpses('ashore'), []);
});

void test('the wake arch and baked shadows emerge together, keep their alignment on a world shift, and clear after standing', (): void => {
  const world: World = createWorld(loadContent(), { seed: 3, save: null, opening: true });
  const wake = must(world.wake, 'wake');
  const shown: number[] = [];
  const group: Group = new Group();
  const glimpses: VoidGlimpses = {
    group, uniforms: glimpseUniforms(world.zone.floorHeight), count: 3, ready: Promise.resolve(),
    show(set: number): void { shown.push(set); },
    dispose(): void {},
  };
  const view: ZoneView = buildVoidView(world.zone, 'mobile', null, glimpses, createMistLamps(new Scene()));
  const focus: ViewFocus = { look: null, figure: { height: 2, reach: 0.5, span: null }, flash: 0, storm: 1, wakeAir: 1 };
  const receiver = view.group.children.find((node: Object3D): boolean => node instanceof Mesh && node.material instanceof ShaderMaterial && Object.hasOwn(node.material.uniforms, 'uWakeLightAt'));
  assert.ok(receiver instanceof Mesh && receiver.material instanceof ShaderMaterial);
  const baked: unknown = receiver.material.uniforms['uWakeLightAt']?.value;
  assert.ok(baked instanceof Vector4);
  try {
    view.update(0, 0, world, focus);
    assert.equal(group.visible, false);
    assert.equal(baked.z, 0);
    assert.equal(glimpses.uniforms.uVeilSolid.value, 0);
    wake.elapsed = WAKE_ARCH.revealFrom + WAKE_ARCH.revealIn;
    view.update(wake.elapsed, 0.1, world, focus);
    assert.deepEqual(shown, [0]);
    assert.equal(group.visible, true);
    assert.equal(group.position.x, world.player.pos.x + WAKE_ARCH.offsetX);
    assert.equal(group.position.z, world.player.pos.z + WAKE_ARCH.offsetZ);
    assert.equal(baked.x, group.position.x);
    assert.equal(baked.y, group.position.z);
    assert.equal(baked.z, glimpses.uniforms.uVeilShow.value);
    assert.equal(glimpses.uniforms.uVeilSolid.value, 1);
    world.shift = { x: 8, z: -5 };
    world.player.pos = { x: world.player.pos.x + 8, z: world.player.pos.z - 5 };
    view.update(2, 0.1, world, focus);
    assert.equal(baked.x, world.player.pos.x + WAKE_ARCH.offsetX);
    assert.equal(baked.y, world.player.pos.z + WAKE_ARCH.offsetZ);
    world.wake = null;
    view.update(30, 26, world, { ...focus, wakeAir: 0 });
    assert.equal(group.visible, true);
    assert.equal(glimpses.uniforms.uVeilShow.value, VOID_VIEW.glimpseOpacity);
    world.player.pos = { x: world.player.pos.x + WAKE_ARCH.leave * 2, z: world.player.pos.z };
    view.update(31, 0.1, world, focus);
    assert.equal(group.visible, true);
    view.update(34, 1 / WAKE_ARCH.fadeRate, world, focus);
    assert.equal(group.visible, false);
    assert.equal(group.scale.x, 1);
    assert.equal(baked.z, 0);
    assert.equal(glimpses.uniforms.uVeilSolid.value, 0);
    assert.deepEqual(shown, [0]);
  } finally {
    view.dispose();
  }
});

void test('the arch a new player woke under stands behind them, in the surf too, until they have walked off', (): void => {
  assert.equal(wakeArchLeft(WAKE_ARCH.leave - 1), false);
  assert.equal(wakeArchLeft(WAKE_ARCH.leave + 1), true);
});

void test('returning in Act II, revisiting the mist, and already owning the journal keep the original distant gusts', (): void => {
  for (const arrival of ['return', 'act-two', 'journal-owned'] as const) {
    const [first] = walkingGlimpses(arrival);
    assert.ok(first !== undefined);
    assert.ok(Math.abs(first.distance - MIST.gustReach * VOID_VIEW.glimpseShare) < 1e-6);
  }
});

void test('a journal ahead takes the first gust and the next ruins use the distant staging', (): void => {
  const [first] = walkingGlimpses('journal-ahead');
  assert.ok(first !== undefined && first.walked > 60);
  assert.ok(Math.abs(first.distance - MIST.gustReach * VOID_VIEW.glimpseShare) < 1e-6);
});

void test('when another find takes the first gust before the journal appears, the next unaimed gust shows distant ruins', (): void => {
  const [first] = walkingGlimpses('other-find');
  assert.ok(first !== undefined && first.walked > 80);
  assert.ok(Math.abs(first.distance - MIST.gustReach * VOID_VIEW.glimpseShare) < 1e-6);
});
