import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Material, Object3D, Scene as SceneType } from 'three';
import { AnimationClip, Bone, BoxGeometry, BufferAttribute, BufferGeometry, Frustum, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Skeleton, SkinnedMesh, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import type { MomentDef, MomentEcho } from '../../sim/content/moment-types.ts';
import type { Content, MonsterDef, RigDef } from '../../sim/content/types.ts';
import { wearKey, wornWearables } from '../../sim/wear.ts';
import { settle } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { configureRenderBudget, QUALITY_TIERS, renderBudget } from '../mobile/quality.ts';
import { createMomentFigures } from './moment-figures.ts';
import { drawPosedSkins } from './skin-sight.ts';
import type { CharacterLibrary, LoadedRig, LoadedWearable, RigClipSet } from './character-loader.ts';
import type { MomentView } from './moment-view.ts';
import type { MomentCompiler } from './moment-warm.ts';
import { createMomentView } from './moment-view.ts';
import type { FramePacer } from './paced-work.ts';
import { PACED_WORK } from './paced-work.ts';
import type { ParticleSystem } from './particles.ts';

const loaded: Content = loadContent();

const content: Content = {
  ...loaded,
  props: new Map(),
  surfaces: new Map(),
  moments: { ...loaded.moments, defs: new Map([...loaded.moments.defs].map(([id, def]: [string, MomentDef]): [string, MomentDef] => [id, { ...def, props: [] }])) },
};

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

const PARTICLES: ParticleSystem = { burst: (): void => undefined, setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };

const RIG_NAME: string = 'warm-rig:';

interface Compiled {
  readonly meshes: readonly Object3D[];
}

interface FakeCompiler extends MomentCompiler {
  readonly compiled: Compiled[];
  readonly uploads: Texture[];
}

function fakeCompiler(): FakeCompiler {
  const compiled: Compiled[] = [];
  const uploads: Texture[] = [];
  return {
    compiled,
    uploads,
    compileAsync(target: Object3D, _viewer: Camera, _lit: SceneType): Promise<unknown> {
      const meshes: Object3D[] = [];
      target.traverse((object: Object3D): void => {
        if (object.type === 'Mesh') meshes.push(object);
      });
      compiled.push({ meshes });
      return Promise.resolve(target);
    },
    initTexture(texture: Texture): void {
      uploads.push(texture);
    },
    strips(): null {
      return null;
    },
  };
}

function monsterOf(id: string): MonsterDef {
  return must(content.monsters.get(id), id);
}

function fakeRig(def: RigDef, texture: Texture): LoadedRig {
  const template: Group = new Group();
  template.name = `${RIG_NAME}${def.id}`;
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ map: texture })));
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: new AnimationClip('run', 1, []), gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  return { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function echoRig(echo: MomentEcho): string {
  return echo.look?.rig ?? monsterOf(echo.monster).rig;
}

function makeReady(library: CharacterLibrary, rigId: string, texture: Texture): void {
  const def: RigDef = must(content.rigs.get(rigId), rigId);
  library.rigs.set(def.id, fakeRig(def, texture));
  for (const moment of content.moments.defs.values()) {
    for (const echo of moment.echoes) {
      if (echoRig(echo) !== rigId) continue;
      const monster: MonsterDef = monsterOf(echo.monster);
      for (const id of wornWearables(content, rigId, echo.look?.wear ?? monster.wear, null)) {
        library.wearables.set(wearKey(def.frame, id), { def: must(content.wearables.get(id), id), frame: def.frame, model: '', pieces: [], drawn: [], iconWith: [] });
      }
      for (const id of echo.look?.gear ?? monster.gear) library.attachments.set(id, { def: must(content.attachments.get(id), id), template: new Group() });
    }
  }
}

function rigRootsOf(view: MomentView, scene: Scene): Object3D[] {
  const hide: () => void = view.showWarm(0, 0);
  const roots: Object3D[] = [];
  scene.traverse((object: Object3D): void => {
    if (object.name.startsWith(RIG_NAME)) roots.push(object);
  });
  hide();
  return roots;
}

void test('dormant Echoes outside the phone camera are skipped only for mobile draws', (): void => {
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const echo: MomentEcho = must([...content.moments.defs.values()].flatMap((moment: MomentDef) => moment.echoes).find((entry: MomentEcho): boolean => echoRig(entry) === 'human_elder'), 'elder');
  makeReady(library, 'human_elder', new Texture());
  const rig: LoadedRig = must(library.rigs.get('human_elder'), 'rig');
  const bone: Bone = new Bone();
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  const skin: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  rig.template.add(bone, skin);
  skin.bind(new Skeleton([bone]));
  const original = renderBudget();
  try {
    for (const tier of [QUALITY_TIERS.mobile, QUALITY_TIERS.desktop]) {
      configureRenderBudget(tier);
      const figures = createMomentFigures({ content, library, feather: false });
      const figure = must(figures.make(1, new Group(), { echo: 0, pos: { x: 100, z: 0 }, facing: 0, turned: false, monsterId: null }, echo), 'figure');
      const mesh = figure.rig.root.getObjectByProperty('isSkinnedMesh', true);
      assert.ok(mesh instanceof SkinnedMesh);
      figure.rig.root.updateMatrixWorld(true);
      const camera: PerspectiveCamera = new PerspectiveCamera(45, 1, 0.1, 50);
      const view: Frustum = new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
      assert.equal(mesh.frustumCulled, tier.name === 'mobile');
      if (!mesh.frustumCulled) continue;
      assert.ok(mesh.intersectsFrustum(view));
      drawPosedSkins((): void => {
        assert.equal(mesh.intersectsFrustum(view), false);
        figure.rig.root.position.set(0, 0, -5);
        figure.rig.root.updateMatrixWorld(true);
        assert.ok(mesh.intersectsFrustum(view));
      });
    }
  } finally {
    configureRenderBudget(original);
  }
});

function echoesOf(rigId: string): number {
  let count: number = 0;
  for (const def of content.moments.defs.values()) for (const echo of def.echoes) if (echoRig(echo) === rigId) count += 1;
  return count;
}

function underAny(object: Object3D, roots: ReadonlySet<Object3D>): boolean {
  for (let at: Object3D | null = object; at !== null; at = at.parent) if (roots.has(at)) return true;
  return false;
}

function momentView(library: CharacterLibrary, scene: Scene, pacer: FramePacer = PACER): MomentView {
  return createMomentView({ scene, loader: new GLTFLoader(), content, library, dresser: (_dress: Readonly<Record<string, string>>, material: Material): Material => material, tier: QUALITY_TIERS.desktop, particles: PARTICLES, flash: (): void => undefined, trauma: (): void => undefined }, pacer);
}

void test('a moment rig that arrives later is warmed on its own, and the moments warmed before are kept rather than rebuilt', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const first: Texture = new Texture();
  const later: Texture = new Texture();
  const firstRig: string = 'human_elder';
  const laterRig: string = 'human_woman';
  makeReady(library, firstRig, first);
  const view: MomentView = momentView(library, scene);
  const compiler: FakeCompiler = fakeCompiler();

  await view.prepare(compiler, camera);
  const before: readonly Object3D[] = rigRootsOf(view, scene);
  assert.equal(before.length, echoesOf(firstRig));
  assert.ok(before.length > 0);

  makeReady(library, laterRig, later);
  await view.prepare(compiler, camera);
  const after: readonly Object3D[] = rigRootsOf(view, scene);
  const added: Set<Object3D> = new Set<Object3D>(after.filter((root: Object3D): boolean => !before.includes(root)));

  assert.ok(before.every((root: Object3D): boolean => after.includes(root)), 'a figure warmed before was rebuilt');
  assert.equal(added.size, echoesOf(laterRig));
  assert.ok([...added].every((root: Object3D): boolean => root.name === `${RIG_NAME}${laterRig}`));
  const second: Compiled = must(compiler.compiled[1], 'second compile');
  assert.equal(compiler.compiled.length, 2);
  assert.ok(second.meshes.length > 0);
  assert.ok(second.meshes.every((mesh: Object3D): boolean => underAny(mesh, added)), 'the second warm compiled more than the new figures');
  assert.equal(compiler.uploads.filter((texture: Texture): boolean => texture === first).length, 1);
  assert.equal(compiler.uploads.filter((texture: Texture): boolean => texture === later).length, 1);
});

void test('figures dressed ahead are made one a frame and get their textures, are built for no light yet, and leave the door nothing to do', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const later: Texture = new Texture();
  const laterRig: string = 'human_woman';
  let clock: number = 0;
  let frames: number = 0;
  const slow: FramePacer = {
    now: (): number => {
      clock += PACED_WORK.frameBudgetMs;
      return clock;
    },
    next: (): Promise<void> => {
      frames += 1;
      return Promise.resolve();
    },
  };
  makeReady(library, 'human_elder', new Texture());
  const view: MomentView = momentView(library, scene, slow);
  const compiler: FakeCompiler = fakeCompiler();

  await view.warm(compiler, camera);
  assert.equal(compiler.compiled.length, 1);
  makeReady(library, laterRig, later);
  frames = 0;
  await view.dressAhead(compiler, camera);
  const added: readonly Object3D[] = rigRootsOf(view, scene).filter((root: Object3D): boolean => root.name === `${RIG_NAME}${laterRig}`);
  assert.equal(added.length, echoesOf(laterRig));
  assert.ok(frames >= added.length - 1, `${frames} frames for ${added.length} figures`);
  assert.equal(compiler.uploads.filter((texture: Texture): boolean => texture === later).length, 1);

  await view.warm(compiler, camera);
  assert.equal(compiler.compiled.length, 1);
});

void test('warming again with no new moment rig ready compiles and uploads nothing', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  makeReady(library, 'human_elder', new Texture());
  const view: MomentView = momentView(library, scene);
  const compiler: FakeCompiler = fakeCompiler();

  await view.prepare(compiler, camera);
  const uploads: number = compiler.uploads.length;
  const roots: readonly Object3D[] = rigRootsOf(view, scene);
  await view.prepare(compiler, camera);

  assert.equal(compiler.compiled.length, 1);
  assert.equal(compiler.uploads.length, uploads);
  assert.deepEqual(rigRootsOf(view, scene), roots);
});

void test('late clothing uploads wait for a zone with moments', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const rigId: string = 'human_elder';
  makeReady(library, rigId, new Texture());
  const clothes: ReadonlyMap<string, LoadedWearable> = new Map<string, LoadedWearable>(library.wearables);
  library.wearables.clear();
  const view: MomentView = momentView(library, scene);
  const compiler: FakeCompiler = fakeCompiler();
  const world: World = createWorld(content, { seed: 2, save: null, opening: true });

  await view.warm(compiler, camera);
  assert.equal(rigRootsOf(view, scene).length, 0);

  for (const [key, worn] of clothes) library.wearables.set(key, worn);
  view.update(0, world);
  await settle();
  assert.equal(compiler.compiled.length, 1);
  assert.equal(rigRootsOf(view, scene).length, 0);
  view.update(0, worldIn(content, 'hall_of_time', 2));
  await settle();

  assert.equal(rigRootsOf(view, scene).length, echoesOf(rigId));
  assert.equal(compiler.compiled.length, 2);
});
