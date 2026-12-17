import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, Mesh, ShaderMaterial } from 'three';
import { shapeArena } from '../../test/shape-support.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { HERO } from '../../sim/hero.ts';
import type { ActorView, SyncOptions } from './actor-view.ts';
import { createActorView, poseOf } from './actor-view.ts';
import type { CharacterLibrary, GaitClip, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { FLIGHT_MORPH } from './flight-morph.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const OPTIONS: SyncOptions = { rise: 1, floor: 0, turnRate: 22, seen: true };
const SPAN_FRAMES: number = Math.ceil(FLIGHT_MORPH.span / DT) + 2;

function viewOf(def: RigDef): ActorView {
  const gaits: GaitClip[] = def.gaits.map((gait): GaitClip => ({ clip: new AnimationClip(gait.clip, 1, []), groundSpeed: gait.groundSpeed }));
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run: new AnimationClip('run', 1, []), gaits, hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  return createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), HERO.size, 0);
}

function phoenixOf(view: ActorView): Mesh | undefined {
  return view.rig.root.children.find((child): child is Mesh => child instanceof Mesh && child.material instanceof ShaderMaterial);
}

function uniform(mesh: Mesh, name: string): number {
  const material = mesh.material;
  if (!(material instanceof ShaderMaterial)) return Number.NaN;
  const value: unknown = material.uniforms[name]?.value;
  return typeof value === 'number' ? value : Number.NaN;
}

interface Frame {
  readonly scale: number;
  readonly visible: boolean;
  readonly form: number;
  readonly bird: boolean;
}

function frame(view: ActorView, rest: number): Frame {
  const bird: Mesh | undefined = phoenixOf(view);
  return { scale: view.rig.model.scale.x / rest, visible: view.rig.model.visible, form: bird === undefined ? 0 : uniform(bird, 'uForm'), bird: bird !== undefined };
}

function fly(view: ActorView, world: World, frames: number, down: boolean | null): Frame[] {
  const seen: Frame[] = [];
  const rest: number = view.rig.def.scale;
  for (let index: number = 0; index < frames; index += 1) {
    stepWorld(world, index === 0 && down !== null ? [{ type: 'hold', slot: 0, down }, ...(down ? [{ type: 'skill' as const, slot: 0, aim: world.player.pos, targetId: null }] : [])] : [], DT);
    view.sync(DT, poseOf(world.player, null), OPTIONS);
    seen.push(frame(view, rest));
  }
  return seen;
}

function assertSmooth(frames: readonly Frame[], label: string): void {
  for (let index: number = 1; index < frames.length; index += 1) {
    const before: Frame | undefined = frames[index - 1];
    const after: Frame | undefined = frames[index];
    if (before === undefined || after === undefined) continue;
    assert.ok(Math.abs(after.scale - before.scale) <= 0.3, `${label}: body scale jumped at frame ${index}`);
    assert.ok(Math.abs(after.form - before.form) <= 0.2, `${label}: phoenix form jumped at frame ${index}`);
    if (before.visible !== after.visible) assert.ok(Math.min(before.scale, after.scale) <= FLIGHT_MORPH.bodyFloor + 0.02, `${label}: body vanished while large`);
  }
}

for (const hero of content.player.heroes) {
  void test(`Ember Swift morphs the ${hero.name} into the phoenix and back without a frame jump`, (): void => {
    const def: RigDef = must(content.rigs.get(hero.rig), hero.rig);
    const view: ActorView = viewOf(def);
    const world: World = shapeArena(['ember_swift']);
    const rest: number = view.rig.model.scale.x;
    const takeoff: Frame[] = fly(view, world, SPAN_FRAMES, true);
    const first: Frame | undefined = takeoff[0];
    assert.ok(first !== undefined && first.visible && first.bird && first.scale > 0.95, 'the body is still whole on the first flying frame');
    assertSmooth(takeoff, `${hero.id} take-off`);
    const flown: Frame | undefined = takeoff.at(-1);
    assert.ok(flown !== undefined && !flown.visible && flown.form === 1);
    const landing: Frame[] = fly(view, world, SPAN_FRAMES, false);
    assertSmooth([flown, ...landing], `${hero.id} landing`);
    const landed: Frame | undefined = landing.at(-1);
    assert.ok(landed !== undefined && landed.visible && !landed.bird);
    assert.equal(view.rig.model.scale.x, rest);
    assert.equal(view.rig.model.position.y, 0);
    view.dispose();
  });
}

void test('a tap released at once reverses the morph from where it stands', (): void => {
  const view: ActorView = viewOf(must(content.rigs.get(content.player.hero.rig), 'hero rig'));
  const world: World = shapeArena(['ember_swift']);
  const frames: Frame[] = [...fly(view, world, 3, true), ...fly(view, world, SPAN_FRAMES, false)];
  assertSmooth(frames, 'tap');
  assert.ok(frames.every((seen: Frame): boolean => seen.visible));
  assert.equal(phoenixOf(view), undefined);
  view.dispose();
});

void test('dying in flight brings the body back instead of leaving the bird', (): void => {
  const view: ActorView = viewOf(must(content.rigs.get(content.player.hero.rig), 'hero rig'));
  const world: World = shapeArena(['ember_swift']);
  fly(view, world, SPAN_FRAMES, true);
  view.die();
  const frames: Frame[] = fly(view, world, SPAN_FRAMES, null);
  assertSmooth(frames, 'death');
  assert.ok(frames.at(-1)?.visible === true);
  assert.equal(phoenixOf(view), undefined);
  view.dispose();
});

void test('disposing mid-morph restores the body and drops the bird', (): void => {
  const view: ActorView = viewOf(must(content.rigs.get(content.player.hero.rig), 'hero rig'));
  const world: World = shapeArena(['ember_swift']);
  const rest: number = view.rig.model.scale.x;
  fly(view, world, 10, true);
  view.dispose();
  assert.equal(view.rig.model.scale.x, rest);
  assert.equal(view.rig.model.visible, true);
  assert.equal(phoenixOf(view), undefined);
});
