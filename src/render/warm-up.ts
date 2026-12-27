import type { BufferGeometry, Camera, Light, Material, Object3D, Texture } from 'three';
import { FogExp2, InstancedMesh, Scene } from 'three';
import { warnInConsole } from '../backend/console-log.ts';
import type { Timers } from '../backend/backend.ts';
import { within } from '../bounded-wait.ts';
import type { FreshPace } from './fresh-pace.ts';
import { createFreshPace, FRESH_PACE } from './fresh-pace.ts';
import type { CostLimit, CoverPace, FrameBudget, FramePacer } from './paced-work.ts';
import { browserPacer, framesOf, PACED_WORK, workPaced } from './paced-work.ts';
import { asSeeThrough, opaqueSwitchables } from './see-through.ts';
import type { ShaderShare, ShadersLeft } from './shader-share.ts';
import { shownLights } from './next-lights.ts';
import { hiddenDecals, safeToRebuild } from './next-look-objects.ts';
import { unlitOf } from './lit-materials.ts';
import { createShaderShare, lookingOn } from './shader-share.ts';
import type { Linking } from '../three-kit/link-ready.ts';
import type { TextureStrips } from '../three-kit/strip-upload.ts';
import { stripPlan } from '../three-kit/strip-upload.ts';
import type { DrawnPrograms } from '../three-kit/drawn-programs.ts';
import type { LooksSeen, WarmLooks } from './warm-looks.ts';
import { createWarmLooks, looksBetween, NO_LOOKS } from './warm-looks.ts';
import type { WarmShare } from './warm-share.ts';
import { createWarmShare } from './warm-share.ts';
import type { WarmSurvey } from './warm-survey.ts';
import { geometryOf, hasImage, materialsOf, survey, surveyOf } from './warm-survey.ts';

export { texturesOf } from './warm-survey.ts';

export const WARM_UP = {
  bodiesWaitMs: 6000,
  compileWaitMs: 20_000,
  textureBytesPerFrame: 12 * 1024 * 1024,
  drawCostPerFrame: 4 * 1024 * 1024,
  drawFixedCost: 128 * 1024,
  bytesPerTexel: 4,
  mipmapShare: 4 / 3,
  unknownTextureBytes: 1024 * 1024,
  linksAtOnce: 6,
  linksInView: 1,
  linksAhead: 3,
  freshMaterialsPerDraw: 4,
  freshMaterialsInView: 1,
  firstPassShare: 0.9,
} as const;

type Active = () => boolean;
export type WarmTally = (done: number, total: number) => void;

const UNCOUNTED: WarmTally = (): void => undefined;

export interface LinkReporter {
  readonly linking?: Linking | null;
  readonly primeNext?: () => boolean;
}

export interface UploadPace {
  readonly pacer: FramePacer;
  readonly bytesPerFrame: number;
}

export interface ShaderCompiler extends TextureUploader, LinkReporter {
  compileAsync(target: Object3D, viewer: Camera): Promise<Object3D>;
  drawOnce(target: Object3D, viewer: Camera): void;
  readonly shadersLeft?: () => ShadersLeft;
  readonly drawnWith?: DrawnPrograms;
}

export interface Sortable {
  sortObjects: boolean;
}

export function unsorted(target: Sortable, draw: () => void): void {
  const sorted: boolean = target.sortObjects;
  target.sortObjects = false;
  try {
    draw();
  } finally {
    target.sortObjects = sorted;
  }
}

let warmedTextures: WeakMap<Texture, number> = new WeakMap<Texture, number>();
let warmedGeometries: WeakSet<BufferGeometry> = new WeakSet<BufferGeometry>();
let warmedDrawables: WeakMap<Object3D, string> = new WeakMap<Object3D, string>();

interface Compiled {
  readonly lit: string;
  readonly started: Promise<Object3D>;
}

let compiledDrawables: WeakMap<Object3D, Compiled> = new WeakMap<Object3D, Compiled>();

export function resetWarmupCaches(): void {
  warmedTextures = new WeakMap<Texture, number>();
  warmedGeometries = new WeakSet<BufferGeometry>();
  warmedDrawables = new WeakMap<Object3D, string>();
  compiledDrawables = new WeakMap<Object3D, Compiled>();
}

export function lightingOf(scene: Scene, lights: readonly Light[]): string {
  const kinds: string[] = lights.map((light: Light): string => `${light.type}${light.castShadow ? '+shadow' : ''}`).toSorted();
  const fog: string = scene.fog === null ? 'clear' : scene.fog instanceof FogExp2 ? 'fog-exp2' : 'fog';
  return `${fog}|${kinds.join(',')}`;
}

export function unwarm(root: Object3D): void {
  root.traverse((object: Object3D): void => {
    compiledDrawables.delete(object);
    warmedDrawables.delete(object);
  });
}

function uploadable(texture: Texture): boolean {
  return warmedTextures.get(texture) !== texture.version && hasImage(texture);
}

function dimension(image: unknown, key: string): number {
  if (image === null || typeof image !== 'object') return 0;
  const value: unknown = Reflect.get(image, key);
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function textureBytes(texture: Texture): number {
  const image: unknown = texture.image;
  const data: unknown = image !== null && typeof image === 'object' ? Reflect.get(image, 'data') : null;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  const texels: number = dimension(image, 'width') * dimension(image, 'height');
  if (texels === 0) return WARM_UP.unknownTextureBytes;
  return texels * WARM_UP.bytesPerTexel * (texture.generateMipmaps ? WARM_UP.mipmapShare : 1);
}

export function drawCost(object: Object3D): number {
  return WARM_UP.drawFixedCost + freshBytes(object);
}

function freshBytes(object: Object3D): number {
  const geometry: BufferGeometry | null = geometryOf(object);
  if (geometry === null || warmedGeometries.has(geometry)) return 0;
  let bytes: number = geometry.index === null ? 0 : geometry.index.array.byteLength;
  for (const attribute of Object.values(geometry.attributes)) bytes += attribute.array.byteLength;
  return bytes;
}

export interface TextureUploader {
  initTexture(texture: Texture): void;
  strips(texture: Texture): TextureStrips | null;
  readonly maxTextureSize?: number;
}

export function textureLimit(uploader: TextureUploader, bytesPerFrame: number = WARM_UP.textureBytesPerFrame): CostLimit<Texture> {
  const maxSize: number = uploader.maxTextureSize ?? 0;
  return { perFrame: bytesPerFrame, cost: (texture: Texture): number => (stripPlan(texture, maxSize) === null ? textureBytes(texture) : 0) };
}

const stripsInFlight: WeakMap<Texture, TextureStrips> = new WeakMap<Texture, TextureStrips>();

async function uploadTextures(uploader: TextureUploader, textures: readonly Texture[], uploaded: (texture: Texture) => void, pacer: FramePacer, bytesPerFrame: number = WARM_UP.textureBytesPerFrame, active?: Active): Promise<void> {
  const striped: Texture[] = [];
  await workPaced(
    textures,
    (texture: Texture): void => {
      const strips: TextureStrips | null = uploader.strips(texture);
      if (strips === null) {
        uploader.initTexture(texture);
      } else {
        stripsInFlight.set(texture, strips);
        striped.push(texture);
      }
      uploaded(texture);
    },
    pacer,
    PACED_WORK.frameBudgetMs,
    textureLimit(uploader, bytesPerFrame),
    active,
  );
  await finishStrips(striped, pacer);
}

async function finishStrips(textures: readonly Texture[], pacer: FramePacer): Promise<void> {
  const unfinished: readonly Texture[] = textures.filter((texture: Texture): boolean => stripsInFlight.has(texture));
  const texture: Texture | undefined = unfinished[0];
  if (texture === undefined) return;
  await pacer.next();
  if (stripsInFlight.get(texture)?.next() === true) stripsInFlight.delete(texture);
  await finishStrips(unfinished, pacer);
}

export function uploadPaced(uploader: TextureUploader, textures: readonly Texture[], uploaded: WeakMap<Texture, number>, pacer: FramePacer, bytesPerFrame: number = WARM_UP.textureBytesPerFrame): Promise<void> {
  const fresh: Texture[] = textures.filter((texture: Texture): boolean => uploaded.get(texture) !== texture.version);
  return uploadTextures(uploader, fresh, (texture: Texture): void => void uploaded.set(texture, texture.version), pacer, bytesPerFrame);
}

const DRAW_LIMIT: CostLimit<Object3D> = { perFrame: WARM_UP.drawCostPerFrame, cost: drawCost };
const SLICE_LIMIT: CostLimit<readonly Object3D[]> = {
  perFrame: WARM_UP.drawCostPerFrame,
  cost: (slice: readonly Object3D[]): number => slice.reduce((bytes: number, object: Object3D): number => bytes + freshBytes(object), 0),
};
const ONE_A_FRAME: FrameBudget = (): number => 0;

interface SliceStage {
  readonly scene: Scene;
  readonly standIns: readonly Object3D[];
  readonly lights: readonly Light[];
  readonly proxy: Scene;
  readonly lit: string;
}

interface Borrowed {
  readonly object: Object3D;
  readonly visible: boolean;
  readonly frustumCulled: boolean;
}

function sliceStage(scene: Scene, standIns: readonly Object3D[], lights: readonly Light[]): SliceStage {
  for (const light of lights) light.updateWorldMatrix(true, false);
  const proxy: Scene = new Scene();
  proxy.matrixWorldAutoUpdate = false;
  proxy.fog = scene.fog;
  proxy.background = scene.background;
  proxy.environment = scene.environment;
  proxy.environmentIntensity = scene.environmentIntensity;
  proxy.environmentRotation.copy(scene.environmentRotation);
  return { scene, standIns, lights, proxy, lit: lightingOf(scene, lights) };
}

function rootOf(object: Object3D): Object3D {
  let current: Object3D = object;
  while (current.parent !== null) current = current.parent;
  return current;
}

function attached(stage: SliceStage, object: Object3D): boolean {
  const root: Object3D = rootOf(object);
  return root === stage.scene || stage.standIns.includes(root);
}

function emptied(object: Object3D): boolean {
  const geometry: BufferGeometry | null = geometryOf(object);
  return geometry !== null && geometry.attributes['position'] === undefined && geometry.morphAttributes.position !== undefined;
}

function heldByAnother(object: Object3D, own: ReadonlySet<Object3D>): boolean {
  for (let holder: Object3D | null = object.parent; holder !== null; holder = holder.parent) {
    if (own.has(holder)) return true;
    if (!holder.visible) return false;
  }
  return false;
}

function borrow(object: Object3D, visible: boolean, frustumCulled: boolean, into: Borrowed[]): void {
  into.push({ object, visible: object.visible, frustumCulled: object.frustumCulled });
  object.visible = visible;
  object.frustumCulled = frustumCulled;
}

function inSlice<T>(stage: SliceStage, drawn: readonly Object3D[], work: (proxy: Scene) => T): T {
  const own: Set<Object3D> = new Set<Object3D>(drawn);
  const borrowed: Borrowed[] = [];
  for (const object of drawn) {
    borrow(object, true, false, borrowed);
    object.traverse((inner: Object3D): void => {
      if (inner === object || own.has(inner) || !inner.visible || materialsOf(inner).length === 0) return;
      borrow(inner, false, inner.frustumCulled, borrowed);
    });
    object.updateWorldMatrix(true, false);
  }
  stage.proxy.children = [...stage.lights.filter((light: Light): boolean => attached(stage, light)), ...drawn.filter((object: Object3D): boolean => !heldByAnother(object, own))];
  try {
    return work(stage.proxy);
  } finally {
    stage.proxy.children = [];
    for (const { object, visible, frustumCulled } of borrowed.toReversed()) {
      object.visible = visible;
      object.frustumCulled = frustumCulled;
    }
  }
}

function stillHere(stage: SliceStage, slice: readonly Object3D[]): Object3D[] {
  return slice.filter((object: Object3D): boolean => attached(stage, object) && !emptied(object));
}

function drawSolid(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, drawn: readonly Object3D[]): void {
  if (drawn.length > 0) inSlice(stage, drawn, (proxy: Scene): void => compiler.drawOnce(proxy, camera));
}

function drawFading(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, drawn: readonly Object3D[]): void {
  const switchable: Material[] = [...new Set(drawn.flatMap((object: Object3D): Material[] => opaqueSwitchables(object)))];
  if (switchable.length > 0) asSeeThrough(switchable, (): void => inSlice(stage, drawn, (proxy: Scene): void => compiler.drawOnce(proxy, camera)));
}

function markDrawn(compiler: ShaderCompiler, stage: SliceStage, drawn: readonly Object3D[]): void {
  for (const object of drawn) {
    for (const material of materialsOf(object)) compiler.drawnWith?.drew(material);
    warmedDrawables.set(object, stage.lit);
    const geometry: BufferGeometry | null = geometryOf(object);
    if (geometry !== null) warmedGeometries.add(geometry);
  }
}

function drawSlice(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, slice: readonly Object3D[]): void {
  const drawn: Object3D[] = stillHere(stage, slice);
  drawSolid(compiler, stage, camera, drawn);
  drawFading(compiler, stage, camera, drawn);
  markDrawn(compiler, stage, drawn);
}

function alone<T>(object: Object3D, work: () => T): T {
  const children: Object3D[] = object.children;
  object.children = [];
  try {
    return work();
  } finally {
    object.children = children;
  }
}

function compileOne(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, object: Object3D): Promise<Object3D> | null {
  if (!attached(stage, object) || emptied(object)) return null;
  try {
    const opaque: Promise<Object3D> = inSlice(stage, [object], (proxy: Scene): Promise<Object3D> => alone(object, (): Promise<Object3D> => compiler.compileAsync(proxy, camera)));
    const switchable: Material[] = opaqueSwitchables(object);
    if (switchable.length === 0) return opaque;
    const clear: Promise<Object3D> = asSeeThrough(switchable, (): Promise<Object3D> => inSlice(stage, [object], (proxy: Scene): Promise<Object3D> => alone(object, (): Promise<Object3D> => compiler.compileAsync(proxy, camera))));
    return Promise.all([opaque, clear]).then((): Object3D => object);
  } catch {
    return null;
  }
}

function compileOnce(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, object: Object3D): Promise<Object3D> | null {
  const compiled: Compiled | undefined = compiledDrawables.get(object);
  if (compiled?.lit === stage.lit) return compiled.started;
  const started: Promise<Object3D> | null = compileOne(compiler, stage, camera, object);
  if (started !== null) compiledDrawables.set(object, { lit: stage.lit, started });
  return started;
}

export function compileInTurn(compiler: LinkReporter, drawables: readonly Object3D[], start: (object: Object3D) => void, pacer: FramePacer, active: Active, atOnce: number = WARM_UP.linksAtOnce): Promise<void> {
  const linking: Linking | null = compiler.linking ?? null;
  if (linking === null) return workPaced(drawables, start, pacer, PACED_WORK.frameBudgetMs, null, active);
  let draining: boolean = false;
  const full = (): boolean => {
    const left: number = linking();
    if (draining && left === 0) compiler.primeNext?.();
    draining = left > 0 && (draining || left >= atOnce);
    return draining;
  };
  return workPaced(drawables, start, pacer, PACED_WORK.frameBudgetMs, null, active, full);
}

export type CompileWait = (compiling: Promise<unknown>) => Promise<unknown>;

async function compilePaced(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, drawables: readonly Object3D[], pacer: FramePacer, active: Active, budget: FrameBudget, atOnce: number = WARM_UP.linksAtOnce): Promise<void> {
  const compiling: Promise<Object3D>[] = [];
  const start = (object: Object3D): void => {
    const started: Promise<Object3D> | null = compileOnce(compiler, stage, camera, object);
    if (started !== null) compiling.push(started);
  };
  await compileInTurn(compiler, drawables, start, pacer, active, atOnce);
  await Promise.allSettled(compiling);
  await primePaced(compiler, pacer, active, budget);
}

export async function primePaced(compiler: ShaderCompiler, pacer: FramePacer, active: Active = (): boolean => true, budget: FrameBudget = ONE_A_FRAME): Promise<void> {
  const budgetMs: number = budget();
  const started: number = pacer.now();
  do {
    if (!active() || compiler.primeNext === undefined || !compiler.primeNext()) return;
  } while (pacer.now() - started < budgetMs);
  await pacer.next();
  await primePaced(compiler, pacer, active, budget);
}

export function primeUnderCover(compiler: ShaderCompiler, { pacer, budget }: CoverPace): Promise<void> {
  const until: number = pacer.now() + WARM_UP.compileWaitMs;
  return primePaced(compiler, pacer, (): boolean => pacer.now() < until, budget);
}

async function uploadFound(compiler: ShaderCompiler, found: WarmSurvey, pacer: FramePacer, active: Active, sent: () => void = (): void => undefined, bytesPerFrame: number = WARM_UP.textureBytesPerFrame): Promise<void> {
  const uploaded = (texture: Texture): void => {
    warmedTextures.set(texture, texture.version);
    sent();
  };
  await uploadTextures(compiler, found.textures.filter(uploadable), uploaded, pacer, bytesPerFrame, active);
  if (active()) await finishStrips(found.textures, pacer);
}

async function drawPaced(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, found: WarmSurvey, pacer: FramePacer, active: Active, budget: FrameBudget): Promise<void> {
  if (!active()) return;
  await uploadFound(compiler, found, pacer, active);
  if (!active()) return;
  await pacer.next();
  const fresh: readonly Object3D[] = found.drawables.filter((object: Object3D): boolean => warmedDrawables.get(object) !== stage.lit);
  await workPaced(framesOf(fresh, DRAW_LIMIT), (slice: readonly Object3D[]): void => drawSlice(compiler, stage, camera, slice), pacer, budget, SLICE_LIMIT, active);
}

function readySlice(ready: Object3D[], looks: WarmLooks, freshest: number = WARM_UP.freshMaterialsPerDraw): Object3D[] {
  let cost: number = 0;
  let fresh: number = 0;
  let count: number = 0;
  for (const object of ready) {
    const unseen: readonly Material[] = looks.unseen(materialsOf(object));
    cost += DRAW_LIMIT.cost(object);
    fresh += looks.countNew(unseen);
    if (count > 0 && (cost > DRAW_LIMIT.perFrame || fresh > freshest)) break;
    looks.see(unseen);
    count += 1;
  }
  return ready.splice(0, count);
}

async function drawInView(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, found: WarmSurvey, pacer: FramePacer, active: Active, looks: WarmLooks = createWarmLooks(undefined), uploads?: UploadPace): Promise<void> {
  if (!active()) return;
  if (uploads !== undefined && found.textures.some(uploadable)) {
    await uploads.pacer.next();
    if (!active()) return;
  }
  await uploadFound(compiler, found, uploads?.pacer ?? pacer, active, undefined, uploads?.bytesPerFrame);
  if (!active()) return;
  await pacer.next();
  if (!active()) return;
  const fresh: Object3D[] = found.drawables.filter((object: Object3D): boolean => warmedDrawables.get(object) !== stage.lit);
  const steps: (() => void)[] = [];
  while (fresh.length > 0) {
    const slice: readonly Object3D[] = readySlice(fresh, looks, WARM_UP.freshMaterialsInView);
    steps.push((): void => {
      const drawn: readonly Object3D[] = stillHere(stage, slice);
      drawSolid(compiler, stage, camera, drawn);
      markDrawn(compiler, stage, drawn);
    });
    if (slice.some((object: Object3D): boolean => opaqueSwitchables(object).length > 0)) steps.push((): void => drawFading(compiler, stage, camera, stillHere(stage, slice)));
  }
  await workPaced(steps, (step: () => void): void => step(), pacer, ONE_A_FRAME, null, active);
}

async function warmTogether(compiler: ShaderCompiler, stage: SliceStage, camera: Camera, found: WarmSurvey, pacer: FramePacer, wait: CompileWait, active: Active, budget: FrameBudget, tally: WarmTally): Promise<void> {
  const { shadersLeft }: ShaderCompiler = compiler;
  const shaders: ShaderShare | null = shadersLeft === undefined ? null : createShaderShare((): number => shadersLeft().compiling);
  const looks: WarmLooks = createWarmLooks(compiler.drawnWith);
  const warmed: WarmShare = createWarmShare({
    uploads: found.textures.filter(uploadable).length,
    looks: looks.total,
    shaders: shaders?.share ?? null,
  });
  const tell = (): void => tally(warmed.share(), 1);
  const ready: Object3D[] = [];
  const compiling: Promise<void>[] = [];
  const waiting: Set<Object3D> = new Set<Object3D>(found.drawables);
  const sleepers: (() => void)[] = [];
  const settle = (object: Object3D): void => {
    if (waiting.delete(object) && warmedDrawables.get(object) !== stage.lit) ready.push(object);
    for (const wake of sleepers.splice(0)) wake();
  };
  const settledNext = (): Promise<void> => new Promise<void>((resolve: () => void): void => void sleepers.push(resolve));
  const ask = (object: Object3D): void => {
    const started: Promise<Object3D> | null = compileOnce(compiler, stage, camera, object);
    if (warmedDrawables.get(object) !== stage.lit) looks.asked(materialsOf(object));
    if (started === null) {
      settle(object);
      return;
    }
    const settled = (): void => settle(object);
    compiling.push(started.then(settled, settled));
  };
  const askAll = async (): Promise<void> => {
    await compileInTurn(compiler, found.drawables, ask, pacer.unheld ?? pacer, active);
    shaders?.allAsked();
    looks.allAsked();
    await wait(Promise.allSettled(compiling));
    for (const object of found.drawables) settle(object);
  };
  const pace: FreshPace = createFreshPace(compiler.drawnWith === undefined ? FRESH_PACE.most : FRESH_PACE.mostNew);
  const drawFrame = (): LooksSeen | null => {
    const budgetMs: number = budget();
    const started: number = pacer.now();
    const before: LooksSeen = looks.seen();
    let sent: number = 0;
    let worked: boolean = false;
    do {
      if (compiler.primeNext?.() !== true) {
        const next: Object3D | undefined = ready[0];
        if (next === undefined || (sent > 0 && sent + freshBytes(next) > WARM_UP.drawCostPerFrame)) break;
        const slice: readonly Object3D[] = readySlice(ready, looks, Math.min(WARM_UP.freshMaterialsPerDraw, pace.allowed));
        sent += SLICE_LIMIT.cost(slice);
        drawSlice(compiler, stage, camera, slice);
      }
      worked = true;
    } while (looks.seen().fresh - before.fresh < pace.allowed && pacer.now() - started < budgetMs);
    return worked ? looksBetween(before, looks.seen()) : null;
  };
  const finished = ({ weight }: LooksSeen): void => {
    warmed.looked(weight);
    tell();
  };
  const drawReady = async (behind: LooksSeen = NO_LOOKS): Promise<void> => {
    if (!active()) return;
    const brought: LooksSeen | null = drawFrame();
    if (brought === null) {
      if (behind !== NO_LOOKS) await pacer.next();
      finished(behind);
      if (ready.length === 0) {
        if (waiting.size === 0) return;
        await settledNext();
      }
      await drawReady();
      return;
    }
    const sentAt: number = pacer.now();
    const trailing: boolean = await (pacer.nextBehind?.() ?? pacer.next().then((): boolean => false));
    const waitedMs: number = pacer.now() - sentAt;
    if (trailing) {
      pace.learn(behind.fresh, waitedMs);
      finished(behind);
      await drawReady(brought);
      return;
    }
    pace.learn(brought.fresh, waitedMs);
    finished(behind);
    finished(brought);
    await drawReady();
  };
  const uploaded = (): void => {
    warmed.uploaded();
    tell();
  };
  const work: Promise<unknown> = Promise.all([askAll(), uploadFound(compiler, found, pacer, active, uploaded).then((): Promise<void> => drawReady())]);
  await (shaders === null ? work : lookingOn(work, tell, pacer.unheld ?? pacer));
  if (active()) tally(1, 1);
}

async function warmPaced(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], pacer: FramePacer, wait: CompileWait | null, active: Active, budget: FrameBudget, tally: WarmTally): Promise<void> {
  const found: WarmSurvey = await survey(scene, standIns, camera, pacer);
  const stage: SliceStage = sliceStage(scene, standIns, found.lights);
  if (wait !== null) {
    await warmTogether(compiler, stage, camera, found, pacer, wait, active, budget, tally);
    return;
  }
  await compilePaced(compiler, stage, camera, found.drawables, pacer, active, budget);
  await drawPaced(compiler, stage, camera, found, pacer, active, budget);
}

function warmScene(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], pacer: FramePacer, wait: CompileWait | null, active: Active = (): boolean => true, budget: FrameBudget = ONE_A_FRAME, tally: WarmTally = UNCOUNTED): Promise<void> {
  return warmPaced(compiler, scene, camera, standIns, pacer, wait, active, budget, tally).catch((error: unknown): void => {
    warnInConsole(`Warming the scene in slices failed: ${String(error)}`);
  });
}

export function warmOnTitle(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], pacer: FramePacer, onTitle: Active): Promise<void> {
  if (!onTitle()) return Promise.resolve();
  return warmScene(compiler, scene, camera, standIns, pacer, null, onTitle);
}

export function drawablesOf(roots: readonly Object3D[]): Object3D[] {
  const drawables: Object3D[] = [];
  const keep = (object: Object3D): void => {
    if (materialsOf(object).length > 0) drawables.push(object);
  };
  for (const root of roots) root.traverse(keep);
  return drawables;
}

function buildKey(object: Object3D): string {
  const geometry: BufferGeometry | null = geometryOf(object);
  const attributes: readonly string[] = geometry === null ? [] : [...Object.keys(geometry.attributes), ...Object.keys(geometry.morphAttributes)].toSorted();
  return [object.type, object instanceof InstancedMesh, object.castShadow, object.receiveShadow, ...attributes, ...materialsOf(object).map((material: Material): string => material.uuid)].join('|');
}

function unbuilt(drawables: readonly Object3D[], lit: string): Object3D[] {
  const seen: Set<string> = new Set<string>();
  return drawables.filter((object: Object3D): boolean => {
    if (compiledDrawables.get(object)?.lit === lit) return false;
    const key: string = buildKey(object);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function pickProgramAgain(object: Object3D): void {
  for (const material of unlitOf(materialsOf(object))) material.needsUpdate = true;
}

export async function compileAhead(compiler: ShaderCompiler, scene: Scene, lights: readonly Light[], drawables: readonly Object3D[], camera: Camera, pacer: FramePacer, live: Active, atOnce: number = WARM_UP.linksInView): Promise<void> {
  const stage: SliceStage = sliceStage(scene, [...new Set<Object3D>(drawables.map(rootOf)), ...lights], lights);
  const left: readonly Object3D[] = unbuilt(drawables, stage.lit);
  const waiting: Object3D[] = left.toReversed();
  const build = async (): Promise<void> => {
    const object: Object3D | undefined = waiting.pop();
    if (object === undefined) return;
    await pacer.next();
    if (!live()) return;
    const built: Promise<Object3D> | null = compileOnce(compiler, stage, camera, object);
    pickProgramAgain(object);
    await Promise.allSettled([built]);
    await build();
  };
  await Promise.all(Array.from({ length: atOnce }, build));
}

export async function drawAhead(compiler: ShaderCompiler, scene: Scene, lights: readonly Light[], drawables: readonly Object3D[], camera: Camera, pacer: FramePacer, live: Active, uploads?: UploadPace): Promise<void> {
  const stage: SliceStage = sliceStage(scene, [...new Set<Object3D>(drawables.map(rootOf)), ...lights], lights);
  const ahead: ShaderCompiler = {
    ...compiler,
    drawOnce: (target: Object3D, viewer: Camera): void => {
      target.traverseVisible(pickProgramAgain);
      compiler.drawOnce(target, viewer);
      target.traverseVisible(pickProgramAgain);
    },
  };
  await drawInView(ahead, stage, camera, surveyOf(drawables), pacer, live, createWarmLooks(compiler.drawnWith), uploads);
}

export interface NextLook {
  readonly within: <T>(work: () => T) => T;
  readonly live: Active;
  readonly shownOnly: boolean;
}

export async function warmNextLook(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], pacer: FramePacer, { within: inLook, live, shownOnly }: NextLook): Promise<void> {
  const ahead: ShaderCompiler = {
    ...compiler,
    compileAsync: (target: Object3D, viewer: Camera): Promise<Object3D> => inLook((): Promise<Object3D> => compiler.compileAsync(target, viewer)),
    drawOnce: (target: Object3D, viewer: Camera): void => inLook((): void => compiler.drawOnce(target, viewer)),
  };
  const found: WarmSurvey = await survey(scene, standIns, camera, pacer);
  const stage: SliceStage = inLook((): SliceStage => sliceStage(scene, standIns, shownLights(scene)));
  const relit: readonly Object3D[] = safeToRebuild(scene, found.drawables, shownOnly);
  await compilePaced(ahead, stage, camera, [...relit, ...safeToRebuild(scene, hiddenDecals(scene), shownOnly)], pacer, live, (): number => PACED_WORK.frameBudgetMs, WARM_UP.linksInView);
  const looks: WarmLooks = createWarmLooks(compiler.drawnWith);
  const newcomers: readonly Object3D[] = relit.filter((object: Object3D): boolean => looks.countNew(materialsOf(object)) > 0);
  await drawInView(ahead, stage, camera, { ...found, drawables: newcomers }, pacer, live, looks);
}

export async function warmInView(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], pacer: FramePacer): Promise<void> {
  try {
    const found: WarmSurvey = await survey(scene, standIns, camera, pacer);
    const stage: SliceStage = sliceStage(scene, standIns, found.lights);
    await compilePaced(compiler, stage, camera, found.drawables, pacer, (): boolean => true, ONE_A_FRAME);
    await drawInView(compiler, stage, camera, found, pacer, (): boolean => true);
  } catch (error: unknown) {
    warnInConsole(`Warming a body in view failed: ${String(error)}`);
  }
}

export function warmUp(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], later: Promise<void> | null = null, pacer: FramePacer = browserPacer()): Promise<void> {
  if (later !== null) void later.then((): Promise<void> => warmUp(compiler, scene, camera, standIns, null, pacer));
  return warmScene(compiler, scene, camera, standIns, pacer, null);
}

export function waitWithin(work: Promise<unknown>, timers: Timers, ms: number): Promise<void> {
  const cancels: (() => void)[] = [];
  const waited: Promise<void> = new Promise<void>((resolve: () => void): void => {
    cancels.push(timers.after(ms, resolve));
  });
  const done = async (): Promise<void> => {
    await Promise.allSettled([work]);
    for (const cancel of cancels) cancel();
  };
  return Promise.race([done(), waited]);
}

export async function warmUpWithin(compiler: ShaderCompiler, scene: Scene, camera: Camera, standIns: readonly Object3D[], timers: Timers, ms: number, later: Promise<void> | null = null, pacer: FramePacer = browserPacer(), latePacer: FramePacer = pacer, budget: FrameBudget = ONE_A_FRAME, tally: WarmTally = UNCOUNTED): Promise<void> {
  const wait: CompileWait = (compiling: Promise<unknown>): Promise<unknown> => within(compiling, timers, WARM_UP.compileWaitMs);
  const first: number = later === null ? 1 : WARM_UP.firstPassShare;
  const warm = (from: number, share: number): Promise<void> => warmScene(compiler, scene, camera, standIns, pacer, wait, undefined, budget, (done: number, total: number): void => tally(from + (share * done) / Math.max(1, total), 1));
  const arrived: Promise<boolean> = later === null ? Promise.resolve(false) : within(later, timers, ms);
  await warm(0, first);
  if (later === null) return;
  const inTime: boolean = await arrived;
  if (inTime) {
    await warm(first, 1 - first);
    return;
  }
  void Promise.allSettled([later]).then((): Promise<void> => warmScene(compiler, scene, camera, standIns, latePacer, wait));
}

export async function placedWithin(arrival: Promise<unknown>, placed: Promise<void>, timers: Timers, ms: number): Promise<void> {
  if (await within(arrival, timers, ms)) await placed;
}
