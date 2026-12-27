import { loadedModel } from './loaded-model.ts';
import type { LoadedModel } from './loaded-model.ts';
import { weightJog } from './weight-jog.ts';
import { finishOf, type ArmourFinish } from './armour-finish.ts';
import type { AnimationClip, Object3D, SkinnedMesh } from 'three';
import { BufferGeometry, FileLoader, LoaderUtils, Material, Mesh, MeshStandardMaterial, PropertyBinding } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { RigRest, RigRestMoment } from '../../sim/content/rig-types.ts';
import type { AttachmentDef, Content, HeroDef, RigActionClip, RigDef, RigGait, RigStanceClips, RigStrikeClip, WearableDef } from '../../sim/content/types.ts';
import type { CharacterNeeds, WearLayer } from '../../sim/wear.ts';
import { droppedWear, wearFrames, wearKey, wearLayers, wearsOnFrame } from '../../sim/wear.ts';
import { heroRig } from '../../sim/hero.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { completeAction, streamPlan, type StreamPlan } from './stream-actions.ts';
import { clipUrl } from '../../sim/content/clips.ts';
import { modelFile } from '../mobile/phone-models.ts';
import { renderBudget } from '../mobile/quality.ts';
import { disposeMaterialTextures, shrinkModelTextures } from '../mobile/textures.ts';
import { hangPanels } from './cloth-panels.ts';
import { groupBodies, skinnedMeshes } from './wearables.ts';
import { coatBody } from './beast-coat.ts';
import type { BodyGroupings } from './wearables.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import type { LoadAttempt } from './stall-limit.ts';
import { STALL, withStallRetries } from './stall-limit.ts';
import type { FetchLane, FetchLanes } from './fetch-lanes.ts';
import { createFetchLanes, FETCH_LANES } from './fetch-lanes.ts';
import { addBoxUvs } from './box-uv.ts';
import { assetUrl } from './asset-url.ts';
import { fitClip } from './clip-fit.ts';
import { dressPiece, plainPanel } from './dress-piece.ts';
import { tintWearPieces } from './wear-tints.ts';
import { mergeRigidAlike, mergeSkinnedAlike } from './merge-alike.ts';
import { fitWeapon } from './weapon-fittings.ts';
import type { LoadedClipFile, PrivateAssets, PrivateClipDeps, PrivateClips, PrivateClipSource } from './private-clips.ts';
import type { PrivateBodyClip, PrivateBodyFiles } from './private-bodies.ts';
import { loadPrivateBody } from './private-bodies.ts';
import { actionClipIds, loadPrivateClips, readPrivateAssets, usePrivateActions } from './private-clips.ts';
import type { KeepLoadingDeps, NamedLoad } from './keep-loading.ts';
import { loadAllKeepTrying } from './keep-loading.ts';
import type { TurnGate } from './paced-work.ts';
import { eachInTurn, OPEN_GATE } from './paced-work.ts';
import { quickFlinch } from './quick-flinch.ts';
import { casterSimplifierReady } from './shadow-caster.ts';

export interface StrikeClip {
  readonly clip: AnimationClip;
  readonly impactTime: number;
}

export interface ActionClip extends StrikeClip {
  readonly others?: readonly StrikeClip[];
}

export interface GaitClip {
  readonly clip: AnimationClip;
  readonly groundSpeed: number;
}

export interface RestMoment {
  readonly clip: AnimationClip;
  readonly free: readonly string[];
}

export interface RestClipSet {
  readonly enter: AnimationClip;
  readonly loop: AnimationClip;
  readonly moments: readonly RestMoment[];
}

export interface StanceClipSet {
  readonly idle: AnimationClip;
  readonly rest?: RestClipSet;
  readonly run?: AnimationClip;
  readonly actions: Map<string, ActionClip>;
}

export interface RigClipSet {
  readonly idle: AnimationClip;
  readonly rest?: RestClipSet;
  readonly run: AnimationClip;
  readonly gaits: readonly GaitClip[];
  readonly hit: readonly AnimationClip[];
  readonly death: readonly AnimationClip[];
  readonly rise: AnimationClip | null;
  readonly actions: Map<string, ActionClip>;
  readonly unarmed: StanceClipSet | null;
  readonly stances: ReadonlyMap<string, StanceClipSet>;
}

export interface LoadedRig {
  readonly def: RigDef;
  readonly template: Object3D;
  readonly clips: RigClipSet;
  readonly bodyParts: readonly string[];
  readonly bodyMasks: ReadonlyMap<string, readonly number[]>;
  readonly fitted: Map<string, readonly BufferGeometry[]>;
  readonly privateBody?: boolean;
}

export interface LoadedAttachment {
  readonly def: AttachmentDef;
  readonly template: Object3D;
}

export interface LoadedWearable {
  readonly finish?: ArmourFinish | undefined;
  readonly def: WearableDef;
  readonly frame: string;
  readonly model: string;
  readonly pieces: readonly SkinnedMesh[];
  readonly drawn: readonly SkinnedMesh[];
  readonly iconWith: readonly SkinnedMesh[];
}

export interface CharacterLibrary {
  readonly rigs: Map<string, LoadedRig>;
  readonly attachments: Map<string, LoadedAttachment>;
  readonly wearables: Map<string, LoadedWearable>;
}

const pending: Map<string, Promise<LoadedModel>> = new Map<string, Promise<LoadedModel>>();

interface PrivateClipUse {
  readonly clips: PrivateClips;
  readonly rigs: ReadonlySet<string>;
}

let privateUse: PrivateClipUse | null = null;

function withPrivateClips(rig: LoadedRig): LoadedRig {
  if (privateUse === null || !privateUse.rigs.has(rig.def.id)) return rig;
  const fit = (source: PrivateClipSource): AnimationClip => fitClip(source.clip, source.scene, rig.template);
  usePrivateActions(rig.clips.actions, rig.def.clips.actions, privateUse.clips, fit);
  for (const [name, stance] of Object.entries(rig.def.clips.stances)) {
    const loaded: StanceClipSet | undefined = rig.clips.stances.get(name);
    if (loaded !== undefined) usePrivateActions(loaded.actions, stance.actions, privateUse.clips, fit);
  }
  return rig;
}

export function usePrivateClips(library: CharacterLibrary, rigIds: Iterable<string>, clips: PrivateClips): void {
  if (clips.size === 0) return;
  privateUse = { clips, rigs: new Set<string>(rigIds) };
  for (const rig of library.rigs.values()) withPrivateClips(rig);
}

let privateBodies: Promise<PrivateAssets | null> = Promise.resolve(null);

export function usePrivateBodies(assets: Promise<PrivateAssets | null>): void {
  privateBodies = assets;
}

export function startPrivateAssets(deps: PrivateClipDeps, rigs: Iterable<RigDef>): Promise<PrivateClips> {
  const assets: Promise<PrivateAssets | null> = readPrivateAssets(deps);
  usePrivateBodies(assets);
  const named: ReadonlySet<string> = actionClipIds(rigs);
  return loadPrivateClips(deps, (key: string): boolean => named.has(key), assets);
}

export function wornOn(rig: Pick<LoadedRig, 'privateBody'>, wear: readonly string[]): readonly string[] {
  return rig.privateBody === true ? [] : wear;
}

const lanes: FetchLanes = createFetchLanes(FETCH_LANES.backgroundAtOnce);

function fileFor(path: string): string {
  return modelFile(path, renderBudget().maxModelTextureSize);
}

export function loadModel(loader: GLTFLoader, path: string, gate: TurnGate = OPEN_GATE, receiving?: () => void, lane: FetchLane = 'foreground'): Promise<LoadedModel> {
  const cached: Promise<LoadedModel> | undefined = pending.get(path);
  if (cached !== undefined) {
    if (lane === 'foreground') lanes.promote(path);
    return cached;
  }
  const fetched: Promise<LoadedModel> = lanes.run(lane, path, async (): Promise<LoadedModel> => loader.parseAsync(await downloadModel(loader, path, receiving), LoaderUtils.extractUrlBase(assetUrl(path))));
  const started: Promise<LoadedModel> = fetched.then(async (gltf: LoadedModel): Promise<LoadedModel> => {
    await gate.turn();
    await addBoxUvs(gltf.scene, gate);
    return shrinkModel(gltf);
  });
  pending.set(path, started);
  started.catch((): void => {
    if (pending.get(path) === started) pending.delete(path);
  });
  return started;
}

export function keepFile(path: string): Promise<void> {
  return lanes.run('background', path, async (): Promise<void> => {
    const answer: Response = await fetch(assetUrl(fileFor(path)), { priority: 'low' });
    await drainPrefetch(answer);
  });
}

export async function drainPrefetch(answer: Response): Promise<void> {
  if (!answer.ok) {
    await answer.body?.cancel();
    throw new Error(`Prefetch failed (${String(answer.status)})`);
  }
  if (answer.body !== null) await answer.body.pipeTo(new WritableStream<Uint8Array>());
}

function downloadModel(loader: GLTFLoader, path: string, receiving: (() => void) | undefined): Promise<string | ArrayBuffer> {
  return withStallRetries((progress: () => void, attempt: number): LoadAttempt<string | ArrayBuffer> => {
    const files: FileLoader = new FileLoader(loader.manager).setResponseType('arraybuffer').setRequestHeader(loader.requestHeader).setWithCredentials(loader.withCredentials);
    const done: Promise<string | ArrayBuffer> = files.loadAsync(assetUrl(fileFor(path), attempt), (event: ProgressEvent): void => {
      progress();
      if (event.loaded > 0) receiving?.();
    });
    return { done, abort: (): void => void files.abort() };
  }, createBrowserTimers(), STALL.limitMs, path, STALL.attempts);
}

function shrinkModel(gltf: LoadedModel): LoadedModel {
  shrinkModelTextures(gltf.scene, renderBudget().maxModelTextureSize);
  return loadedModel(gltf);
}

const kept: Set<string> = new Set<string>();

export function loadKeptModel(loader: GLTFLoader, path: string, gate: TurnGate = OPEN_GATE, receiving?: () => void, lane: FetchLane = 'foreground'): Promise<LoadedModel> {
  kept.add(path);
  return loadModel(loader, path, gate, receiving, lane);
}

export function forgetModel(path: string): void {
  if (kept.has(path)) return;
  const cached: Promise<LoadedModel> | undefined = pending.get(path);
  if (cached === undefined) return;
  pending.delete(path);
  cached.then(disposeModel, ignoreFailure);
}

function ignoreFailure(): undefined {
  return undefined;
}

function disposeModel(gltf: LoadedModel): undefined {
  gltf.scene.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const geometry: unknown = object.geometry;
    if (geometry instanceof BufferGeometry) geometry.dispose();
    const materials: unknown = object.material;
    for (const material of Array.isArray(materials) ? materials : [materials]) {
      if (!(material instanceof Material)) continue;
      disposeMaterialTextures(material);
      material.dispose();
    }
  });
  return undefined;
}

function stripRootMotion(clip: AnimationClip, bone: string): AnimationClip {
  const copy: AnimationClip = clip.clone();
  const track: string = `${PropertyBinding.sanitizeNodeName(bone)}.position`;
  for (const candidate of copy.tracks) {
    if (candidate.name !== track) continue;
    const values = candidate.values;
    const startX: number = values[0] ?? 0;
    const startZ: number = values[2] ?? 0;
    for (let index: number = 0; index + 2 < values.length; index += 3) {
      values[index] = startX;
      values[index + 2] = startZ;
    }
  }
  return copy;
}

function pickClip(def: RigDef, key: string, wanted: string, available: readonly AnimationClip[]): AnimationClip {
  const found: AnimationClip | undefined = available.find((clip: AnimationClip): boolean => clip.name === wanted);
  if (found === undefined) {
    const names: string = available.map((clip: AnimationClip): string => clip.name).join(', ');
    throw new Error(`Rig "${def.id}" maps ${key} to clip "${wanted}", which is not in its files. Available clips: ${names}`);
  }
  return def.rootMotionBone === null ? found : stripRootMotion(found, def.rootMotionBone);
}

interface ClipSource {
  readonly clip: AnimationClip;
  readonly scene: Object3D;
}

export function loadRigFiles<T>(loadBody: (receiving: () => void) => Promise<T>, loadClips: () => Promise<T[]>): Promise<[T, T[]]> {
  let receiving: () => void = ignoreFailure;
  const firstBytes: Promise<void> = new Promise<void>((resolve: () => void): void => {
    receiving = resolve;
  });
  const body: Promise<T> = loadBody(receiving);
  const clips: Promise<T[]> = Promise.race([firstBytes, body]).then(loadClips);
  return Promise.all([body, clips]);
}

function noPrivateBody(): null {
  return null;
}

async function loadRig(loader: GLTFLoader, def: RigDef, backgroundGate?: TurnGate): Promise<LoadedRig> {
  const found: PrivateBodyFiles | null = def.private === undefined ? null : await privateBodies.then((assets: PrivateAssets | null): Promise<PrivateBodyFiles | null> => loadPrivateBody(assets, def)).catch(noPrivateBody);
  const built: LoadedRig | null = found === null ? null : await buildRig(loader, def, found, backgroundGate).catch(noPrivateBody);
  return built ?? buildRig(loader, def, null, backgroundGate);
}

function privateBodyFile(found: PrivateBodyFiles): Promise<LoadedClipFile> {
  shrinkModelTextures(found.body.scene, renderBudget().maxModelTextureSize);
  return Promise.resolve(found.body);
}

async function buildRig(loader: GLTFLoader, publicDef: RigDef, own: PrivateBodyFiles | null, backgroundGate?: TurnGate): Promise<LoadedRig> {
  const def: RigDef = own?.def ?? publicDef;
  const gate: TurnGate = backgroundGate ?? OPEN_GATE;
  const lane: FetchLane = backgroundGate === undefined ? 'foreground' : 'background';
  const plan: StreamPlan = streamPlan(publicDef, def);
  const [main, extras] = await loadRigFiles<LoadedClipFile>(
    (receiving: () => void): Promise<LoadedClipFile> => (own === null ? loadKeptModel(loader, def.url, gate, backgroundGate === undefined ? receiving : undefined, lane) : privateBodyFile(own)),
    (): Promise<LoadedClipFile[]> => Promise.all(plan.files.map((clip: string): Promise<LoadedClipFile> => loadKeptModel(loader, clipUrl(publicDef, clip), gate, undefined, lane))),
  );
  const ownClips: readonly ClipSource[] = (own?.clips ?? []).map((named: PrivateBodyClip): ClipSource => ({ clip: named.clip, scene: named.scene }));
  const sources: ClipSource[] = [...extras.flatMap((extra: LoadedClipFile): ClipSource[] => extra.animations.map((clip: AnimationClip): ClipSource => ({ clip, scene: extra.scene }))), ...ownClips];
  const fitted: AnimationClip[] = await eachInTurn(sources, gate, (source: ClipSource): AnimationClip => fitClip(source.clip, source.scene, main.scene));
  const available: AnimationClip[] = [...main.animations, ...fitted].map((entry: AnimationClip): AnimationClip => weightJog(def, entry));
  const clip = (key: string, wanted: string): AnimationClip => pickClip(def, key, wanted, available);
  const hitClip = (wanted: string): AnimationClip => (own === null ? clip('hit', wanted) : quickFlinch(clip('hit', wanted)));
  const strike = (key: string, entry: RigStrikeClip): StrikeClip => {
    const found: AnimationClip = clip(key, entry.clip);
    return { clip: found, impactTime: found.duration * entry.impactFraction };
  };
  const actionSet = (entries: Readonly<Record<string, RigActionClip>>): Map<string, ActionClip> => {
    const actions: Map<string, ActionClip> = new Map<string, ActionClip>();
    for (const [key, entry] of Object.entries(entries)) {
      const others: readonly StrikeClip[] | undefined = entry.others?.map((other: RigStrikeClip): StrikeClip => strike(key, other));
      actions.set(key, { ...strike(key, entry), ...(others === undefined ? {} : { others }) });
    }
    return actions;
  };
  const actions: Map<string, ActionClip> = actionSet(plan.first);
  for (const [key, entry] of plan.later) {
    const load = async (): Promise<AnimationClip> => {
      const file: LoadedClipFile = await loadKeptModel(loader, clipUrl(publicDef, entry.clip), gate, undefined, 'background');
      const clips: AnimationClip[] = file.animations.map((source: AnimationClip): AnimationClip => weightJog(def, fitClip(source, file.scene, main.scene)));
      return pickClip(def, key, entry.clip, clips);
    };
    void completeAction(actions, key, entry, load).catch((error: unknown): void => {
      warnInConsole(`Rig "${def.id}" kept its fallback for ${key}: ${String(error)}`);
    });
  }
  const restSet = (key: string, rest: RigRest | undefined): Pick<StanceClipSet, 'rest'> => (rest === undefined ? {} : {
    rest: { enter: clip(`${key}.enter`, rest.enter), loop: clip(`${key}.loop`, rest.loop), moments: rest.moments.map((moment: RigRestMoment): RestMoment => ({ clip: clip(`${key}.moment`, moment.clip), free: moment.free })) },
  });
  const stanceSet = (key: string, stance: RigStanceClips): StanceClipSet => {
    const run: Pick<StanceClipSet, 'run'> = stance.run === undefined ? {} : { run: clip(`${key}.run`, stance.run) };
    const stanceActions: Map<string, ActionClip> = actionSet(stance.actions);
    if (stance.actionClipOverrides !== undefined) {
      for (const [name, entry] of Object.entries(def.clips.actions)) {
        const replacement: string | undefined = stance.actionClipOverrides[entry.clip];
        if (replacement === undefined || stanceActions.has(name)) continue;
        const adapted: AnimationClip = clip(`${key}.${name}`, replacement);
        stanceActions.set(name, { clip: adapted, impactTime: adapted.duration * entry.impactFraction });
      }
    }
    return { idle: clip(`${key}.idle`, stance.idle), ...restSet(`${key}.rest`, stance.rest), ...run, actions: stanceActions };
  };
  const bare: RigStanceClips | null = def.clips.unarmed;
  await gate.turn();
  const template: Object3D = cloneSkinned(main.scene);
  await gate.turn();
  if (def.coat !== undefined) await coatBody(template, def.scale, gate);
  const grouping: BodyGroupings = groupBodies(skinnedMeshes(template), def.bodyParts);
  await gate.turn();
  if (def.cloth !== undefined) hangPanels(template, def.cloth);
  return withPrivateClips({
    def,
    template,
    clips: {
      idle: clip('idle', def.clips.idle),
      ...restSet('rest', def.clips.rest),
      run: clip('run', def.clips.run),
      gaits: def.gaits.map((gait: RigGait): GaitClip => ({ clip: clip('gait', gait.clip), groundSpeed: gait.groundSpeed })),
      hit: def.clips.hit.map(hitClip),
      death: def.clips.death.map((wanted: string): AnimationClip => clip('death', wanted)),
      rise: def.clips.rise === null ? null : clip('rise', def.clips.rise),
      actions,
      unarmed: bare === null ? null : stanceSet('unarmed', bare),
      stances: new Map<string, StanceClipSet>(Object.entries(def.clips.stances).map(([name, stance]: [string, RigStanceClips]): [string, StanceClipSet] => [name, stanceSet(`stances.${name}`, stance)])),
    },
    bodyParts: grouping.names,
    bodyMasks: grouping.masks,
    fitted: new Map<string, readonly BufferGeometry[]>(),
    privateBody: own !== null,
  });
}

function isPiece(mesh: SkinnedMesh, names: ReadonlySet<string>): boolean {
  return names.size === 0 || names.has(mesh.name) || names.has(mesh.parent?.name ?? '');
}

function dressLayer(layer: WearLayer, model: LoadedModel, def: WearableDef, dresser: Dresser): SkinnedMesh[] {
  const names: Set<string> = new Set<string>(layer.pieces.map((name: string): string => PropertyBinding.sanitizeNodeName(name)));
  const markPanels: boolean = layer.pieces.some(plainPanel);
  const dressed: SkinnedMesh[] = skinnedMeshes(model.scene).filter((mesh: SkinnedMesh): boolean => isPiece(mesh, names)).map((mesh: SkinnedMesh): SkinnedMesh => {
    const panel: string = names.has(mesh.name) ? mesh.name : mesh.parent?.name ?? mesh.name;
    return dressPiece(mesh, dresser, def.surfaces, markPanels ? panel : undefined);
  });
  if (dressed.length === 0) throw new Error(`Wearable "${def.id}" has no skinned mesh in ${layer.model}`);
  return dressed;
}

export async function loadWearLayers(content: Content, dresser: Dresser, def: WearableDef, frame: string, load: (path: string) => Promise<LoadedModel>, gate: TurnGate = OPEN_GATE): Promise<LoadedWearable> {
  const [base, overlay] = wearLayers(def, frame);
  const [model, extra] = await Promise.all([load(base.model), overlay === undefined ? null : load(overlay.model)]);
  await gate.turn();
  const dressed: SkinnedMesh[] = dressLayer(base, model, def, dresser);
  if (overlay !== undefined && extra !== null) dressed.push(...dressLayer(overlay, extra, def, dresser));
  const pieces: readonly SkinnedMesh[] = tintWearPieces(dressed, def.pieceTints, def.pieceTintsByFrame?.get(frame));
  const beside: Set<string> = new Set<string>(def.iconWith.map((name: string): string => PropertyBinding.sanitizeNodeName(name)));
  const iconWith: SkinnedMesh[] = beside.size === 0 ? [] : skinnedMeshes(model.scene).filter((mesh: SkinnedMesh): boolean => isPiece(mesh, beside));
  await gate.turn();
  return { def, frame, finish: finishOf(content, def), model: base.model, pieces, drawn: mergeSkinnedAlike(pieces), iconWith };
}

function loadWearable(content: Content, loader: GLTFLoader, dresser: Dresser, def: WearableDef, frame: string, gate: TurnGate = OPEN_GATE, lane: FetchLane = 'foreground'): Promise<LoadedWearable> {
  return loadWearLayers(content, dresser, def, frame, (path: string): Promise<LoadedModel> => loadKeptModel(loader, path, gate, undefined, lane), gate);
}

interface FramedWearable {
  readonly def: WearableDef;
  readonly frame: string;
}

export type Dresser = (dress: Readonly<Record<string, string>>, material: Material) => Material;

export function dressAttachment(source: Object3D, dresser: Dresser, surfaces: Readonly<Record<string, string>>): Object3D {
  const template: Object3D = source.clone(true);
  const materials: Map<Material, Material> = new Map();
  template.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    object.castShadow = true;
    const material: unknown = object.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    const dressed: Material = materials.get(material) ?? dresser(surfaces, material.clone());
    materials.set(material, dressed);
    object.material = dressed;
  });
  return mergeRigidAlike(template);
}

async function loadAttachment(content: Content, loader: GLTFLoader, dresser: Dresser, def: AttachmentDef, gate: TurnGate = OPEN_GATE, lane: FetchLane = 'foreground'): Promise<LoadedAttachment> {
  const model: LoadedModel = await loadKeptModel(loader, def.model, gate, undefined, lane);
  await gate.turn();
  const template: Object3D = dressAttachment(model.scene, dresser, def.surfaces);
  fitWeapon(template, content, def, dresser);
  return { def, template };
}

function usedRigs(content: Content): Set<string> {
  const ids: Set<string> = new Set<string>(content.player.heroes.map((hero: HeroDef): string => hero.rig));
  for (const monster of content.monsters.values()) ids.add(monster.rig);
  for (const npc of content.npcs.values()) ids.add(npc.rig);
  for (const moment of content.moments.defs.values()) for (const echo of moment.echoes) if (echo.look !== null) ids.add(echo.look.rig);
  return ids;
}

function rigDefs(content: Content, ids: Iterable<string>): RigDef[] {
  const rigs: RigDef[] = [];
  for (const id of ids) {
    const rig: RigDef | undefined = content.rigs.get(id);
    if (rig !== undefined) rigs.push(rig);
  }
  return rigs;
}

function attachmentDefs(content: Content, ids: Iterable<string>): AttachmentDef[] {
  const defs: AttachmentDef[] = [];
  for (const id of ids) {
    const def: AttachmentDef | undefined = content.attachments.get(id);
    if (def !== undefined) defs.push(def);
  }
  return defs;
}

export function keepFirst<T>(known: Map<string, T>, key: string, made: T): void {
  if (!known.has(key)) known.set(key, made);
}

function framedWearables(content: Content, keys: Iterable<string>): FramedWearable[] {
  const wanted: Set<string> = new Set<string>(keys);
  const found: FramedWearable[] = [];
  for (const frame of wearFrames(content)) {
    for (const def of content.wearables.values()) if (wanted.has(wearKey(frame, def.id)) && wearsOnFrame(def, frame)) found.push({ def, frame });
  }
  return found;
}

function preloadWearables(content: Content): FramedWearable[] {
  const frames: Set<string> = new Set();
  for (const rig of content.rigs.values()) if (rig.frame !== '' && rig.preloadWear !== false) frames.add(rig.frame);
  return [...frames].flatMap((frame: string): FramedWearable[] => [...content.wearables.values()].filter((def: WearableDef): boolean => wearsOnFrame(def, frame)).map((def: WearableDef): FramedWearable => ({ def, frame })));
}

export async function loadCharacters(loader: GLTFLoader, content: Content, dresser: Dresser, needs: CharacterNeeds): Promise<CharacterLibrary> {
  const [rigs, attachments, wearables]: [LoadedRig[], LoadedAttachment[], LoadedWearable[], boolean] = await Promise.all([
    Promise.all(rigDefs(content, needs.rigs).map((def: RigDef): Promise<LoadedRig> => loadRig(loader, def))),
    Promise.all(attachmentDefs(content, needs.attachments).map((def: AttachmentDef): Promise<LoadedAttachment> => loadAttachment(content, loader, dresser, def))),
    Promise.all(framedWearables(content, needs.wearables).map((worn: FramedWearable): Promise<LoadedWearable> => loadWearable(content, loader, dresser, worn.def, worn.frame))),
    casterSimplifierReady(),
  ]);
  return {
    rigs: new Map<string, LoadedRig>(rigs.map((rig: LoadedRig): [string, LoadedRig] => [rig.def.id, rig])),
    attachments: new Map<string, LoadedAttachment>(attachments.map((held: LoadedAttachment): [string, LoadedAttachment] => [held.def.id, held])),
    wearables: new Map<string, LoadedWearable>(wearables.map((worn: LoadedWearable): [string, LoadedWearable] => [wearKey(worn.frame, worn.def.id), worn])),
  };
}

export function loadNeeds(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, needs: CharacterNeeds, gate: TurnGate = OPEN_GATE): Promise<void> {
  return gate.hurry(loadNeedsNow(loader, content, dresser, library, needs));
}

export function loadNeedsPaced(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, needs: CharacterNeeds, gate: TurnGate): Promise<void> {
  return loadNeedsNow(loader, content, dresser, library, needs, gate);
}

export function loadNeedsAhead(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, needs: CharacterNeeds, gate: TurnGate): Promise<void> {
  return loadNeedsNow(loader, content, dresser, library, needs, gate, 'background');
}

async function loadNeedsNow(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, needs: CharacterNeeds, gate: TurnGate = OPEN_GATE, lane: FetchLane = 'foreground'): Promise<void> {
  const rigIds: string[] = [...needs.rigs].filter((id: string): boolean => !library.rigs.has(id));
  const heldIds: string[] = [...needs.attachments].filter((id: string): boolean => !library.attachments.has(id));
  const unworn: FramedWearable[] = framedWearables(content, needs.wearables).filter((worn: FramedWearable): boolean => !library.wearables.has(wearKey(worn.frame, worn.def.id)));
  await Promise.all([
    ...rigDefs(content, rigIds).map(async (def: RigDef): Promise<void> => {
      keepFirst(library.rigs, def.id, await loadRig(loader, def, lane === 'background' ? gate : undefined));
    }),
    ...unworn.map(async (worn: FramedWearable): Promise<void> => {
      keepFirst(library.wearables, wearKey(worn.frame, worn.def.id), await loadWearable(content, loader, dresser, worn.def, worn.frame, gate, lane));
    }),
    ...attachmentDefs(content, heldIds).map(async (def: AttachmentDef): Promise<void> => {
      keepFirst(library.attachments, def.id, await loadAttachment(content, loader, dresser, def, gate, lane));
    }),
  ]);
}

function wearLoads(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, wanted: readonly FramedWearable[], gate: TurnGate): NamedLoad[] {
  const unworn: FramedWearable[] = wanted.filter((worn: FramedWearable): boolean => !library.wearables.has(wearKey(worn.frame, worn.def.id)));
  return unworn.map((worn: FramedWearable): NamedLoad => ({ what: `Wearable ${worn.def.id} on ${worn.frame}`, load: async (): Promise<void> => keepFirst(library.wearables, wearKey(worn.frame, worn.def.id), await loadWearable(content, loader, dresser, worn.def, worn.frame, gate, 'background')) }));
}

export function remainingLoads(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, gate: TurnGate = OPEN_GATE): NamedLoad[] {
  const heldIds: string[] = [...content.attachments.keys()].filter((id: string): boolean => !library.attachments.has(id));
  const rigIds: string[] = [...usedRigs(content)].filter((id: string): boolean => !library.rigs.has(id));
  return [
    ...rigDefs(content, rigIds).map((def: RigDef): NamedLoad => ({ what: `Rig ${def.id}`, load: async (): Promise<void> => keepFirst(library.rigs, def.id, await loadRig(loader, def, gate)) })),
    ...wearLoads(loader, content, dresser, library, preloadWearables(content), gate),
    ...attachmentDefs(content, heldIds).map((def: AttachmentDef): NamedLoad => ({ what: `Attachment ${def.id}`, load: async (): Promise<void> => keepFirst(library.attachments, def.id, await loadAttachment(content, loader, dresser, def, gate, 'background')) })),
  ];
}

export function loadRemainingCharacters(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, deps: KeepLoadingDeps, gate: TurnGate = OPEN_GATE): Promise<void> {
  return loadAllKeepTrying(remainingLoads(loader, content, dresser, library, gate), deps);
}

export function loadDroppedWear(loader: GLTFLoader, content: Content, dresser: Dresser, library: CharacterLibrary, rig: string, deps: KeepLoadingDeps, gate: TurnGate = OPEN_GATE): Promise<void> {
  return loadAllKeepTrying(wearLoads(loader, content, dresser, library, framedWearables(content, droppedWear(content, rig)), gate), deps);
}

export function hasWear(library: CharacterLibrary, frame: string, wearableIds: readonly string[], gear: readonly string[]): boolean {
  return wearableIds.every((id: string): boolean => library.wearables.has(wearKey(frame, id))) && gear.every((id: string): boolean => library.attachments.has(id));
}

export function loadedHeroRig(content: Content, library: CharacterLibrary, hero: PlayerState): LoadedRig | undefined {
  return library.rigs.get(heroRig(content, hero.hero));
}
