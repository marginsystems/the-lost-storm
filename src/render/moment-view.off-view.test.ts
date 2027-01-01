import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadContent } from '../../sim/content/content.ts';
import type { MomentDef, MomentEcho } from '../../sim/content/moment-types.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { wearKey, wornWearables } from '../../sim/wear.ts';
import { TRANSIT_RULES } from '../../sim/world/moment-transit.ts';
import { forceStrike } from '../../sim/world/moments.ts';
import type { MomentState, World } from '../../sim/world/types.ts';
import { settle } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import type { MomentView } from './moment-view.ts';
import { createMomentView } from './moment-view.ts';
import type { ParticleSystem } from './particles.ts';
import type { Sight } from './sight.ts';
import { SIGHT } from './sight.ts';

const FRAME: number = 1 / 30;
const ARRIVAL_FRAMES: number = 400;
const FIGURE_REACH: number = 2;
const RIG_NAME: string = 'off-view-rig';

const PARTICLES: ParticleSystem = { burst: (): void => undefined, setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };

const loaded: Content = loadContent();

const content: Content = {
  ...loaded,
  props: new Map(),
  surfaces: new Map(),
  moments: { ...loaded.moments, defs: new Map([...loaded.moments.defs].map(([id, def]: [string, MomentDef]): [string, MomentDef] => [id, { ...def, props: [], echoes: def.echoes.map((echo: MomentEcho): MomentEcho => ({ ...echo, look: { rig: 'human_elder', wear: [], gear: [], scale: 1 } })) }])) },
};

function elder(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.name = RIG_NAME;
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: new AnimationClip('run', 1, []), gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  return { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

interface Stage {
  readonly scene: Scene;
  readonly view: MomentView;
  readonly world: World;
  readonly look: { seen: boolean; asked: number };
}

function stage(seen: boolean): Stage {
  const scene: Scene = new Scene();
  const def: RigDef = must(content.rigs.get('human_elder'), 'human_elder');
  const library: CharacterLibrary = { rigs: new Map([[def.id, elder(def)]]), attachments: new Map(), wearables: new Map() };
  for (const id of wornWearables(content, def.id, [], null)) library.wearables.set(wearKey(def.frame, id), { def: must(content.wearables.get(id), id), frame: def.frame, model: '', pieces: [], drawn: [], iconWith: [] });
  const look: Stage['look'] = { seen, asked: 0 };
  const sight: Sight = {
    refresh: (): void => {
      look.asked += 1;
    },
    sees: (): boolean => look.seen,
  };
  const view: MomentView = createMomentView({ scene, loader: new GLTFLoader(), content, library, dresser: (_dress: Readonly<Record<string, string>>, material: Material): Material => material, tier: QUALITY_TIERS.desktop, particles: PARTICLES, sight, flash: (): void => undefined, trauma: (): void => undefined });
  const world: World = worldIn(content, 'hall_of_time', 2);
  const moment: MomentState = must(forceStrike(world, world.player.pos, null), 'strike');
  moment.phase = 'dormant';
  return { scene, view, world, look };
}

function drawnFigures(scene: Scene): number {
  let drawn: number = 0;
  scene.traverseVisible((object: Object3D): void => {
    if (object.name === RIG_NAME) drawn += 1;
  });
  return drawn;
}

function figuresIn(world: World): number {
  return world.moments.reduce((sum: number, moment: MomentState): number => sum + moment.figures.length, 0);
}

async function arrive({ view, world }: Stage): Promise<void> {
  view.update(FRAME, world);
  await settle();
  for (let frame: number = 0; frame < ARRIVAL_FRAMES; frame += 1) view.update(FRAME, world);
}

void test('a moment the camera does not see is drawn while it arrives and left out once it stands', async (): Promise<void> => {
  const made: Stage = stage(false);
  assert.ok(figuresIn(made.world) > 0);
  made.view.update(FRAME, made.world);
  await settle();
  made.view.update(FRAME, made.world);
  assert.equal(drawnFigures(made.scene), figuresIn(made.world));
  await arrive(made);
  assert.equal(drawnFigures(made.scene), 0);
});

void test('a moment comes back in the frame the camera turns to it', async (): Promise<void> => {
  const made: Stage = stage(false);
  await arrive(made);
  assert.equal(drawnFigures(made.scene), 0);
  made.look.seen = true;
  made.view.update(FRAME, made.world);
  assert.equal(drawnFigures(made.scene), figuresIn(made.world));
});

void test('the camera is asked again every frame, and never in a zone without moments', (): void => {
  const made: Stage = stage(true);
  made.view.update(FRAME, made.world);
  made.view.update(FRAME, made.world);
  assert.equal(made.look.asked, 2);
  made.world.moments = [];
  made.view.update(FRAME, made.world);
  assert.equal(made.look.asked, 2);
});

void test('a figure that walks out past the edge of its moment is still inside the camera margin', (): void => {
  assert.ok(TRANSIT_RULES.margin + FIGURE_REACH <= SIGHT.margin);
});
