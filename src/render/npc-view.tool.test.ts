import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import type { NpcRoutineState, NpcState } from '../../sim/world/npc-types.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { ActorView, SyncOptions } from './actor-view.ts';
import { createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import type { NpcEntry } from './npc-view.ts';
import { createNpcEntry, refreshNpcPose } from './npc-view.ts';

const DT: number = 1 / 60;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 6, seen: true };

interface Watched {
  readonly npc: NpcState;
  readonly routine: NpcRoutineState;
  readonly view: ActorView;
  readonly chop: AnimationClip;
  readonly shown: boolean[];
}

function carpenter(): Watched {
  const content: Content = loadContent();
  const world: World = worldIn(content, 'hideout', 1);
  const npc: NpcState = must(world.npcs.find((person: NpcState): boolean => person.def.id === 'camp_carpenter'), 'the Carpenter');
  const routine: NpcRoutineState = must(npc.routine, 'carpenter routine');
  const def: RigDef = must(content.rigs.get(npc.def.rig), npc.def.rig);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const chop: AnimationClip = new AnimationClip('Chop', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map([['chop', { clip: chop, impactTime: 0.8 }]]), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: npc.def.tint, glow: npc.def.color, ghost: null, feather: false });
  const shown: boolean[] = [];
  rig.showWeapon = (visible: boolean): void => void shown.push(visible);
  return { npc, routine, view: createActorView(rig, npc.def.scale, npc.facing), chop, shown };
}

function run(view: ActorView, entry: NpcEntry, seconds: number): void {
  for (let elapsed: number = 0; elapsed < seconds; elapsed += DT) view.sync(DT, entry.pose, SYNC);
}

void test('an NPC at work keeps the tool it carries in hand through the work clip', (): void => {
  const { npc, routine, view, chop, shown } = carpenter();
  const entry: NpcEntry = createNpcEntry(npc, view, false);
  routine.action = 'chop';
  refreshNpcPose(npc, entry);
  run(view, entry, 2);
  assert.ok(must(view.rig.mixer.existingAction(chop), 'work animation').isRunning());
  assert.equal(shown.at(-1), true);
  assert.ok(shown.slice(-30).every((visible: boolean): boolean => visible));
  view.dispose();
});

void test('a held gesture that is not work still puts the weapon away', (): void => {
  const { npc, view, chop, shown } = carpenter();
  const entry: NpcEntry = createNpcEntry(npc, view, false);
  view.gesture(null, chop, false);
  run(view, entry, 2);
  assert.equal(shown.at(-1), false);
  view.dispose();
});
