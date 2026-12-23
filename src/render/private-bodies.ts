import type { AnimationClip, Object3D } from 'three';
import type { RigActionClip, RigDef, RigGait, RigPrivateBody, RigPrivateClip, RigStrikeClip } from '../../sim/content/types.ts';
import type { LoadedClipFile, PrivateAssets } from './private-clips.ts';
import { loadPrivateFile } from './private-clips.ts';

export interface PrivateBodyClip {
  readonly id: string;
  readonly clip: AnimationClip;
  readonly scene: Object3D;
}

export interface PrivateBodyFiles {
  readonly def: RigDef;
  readonly body: LoadedClipFile;
  readonly clips: readonly PrivateBodyClip[];
}

export function privateClipIds(body: RigPrivateBody): string[] {
  const ids: Set<string> = new Set<string>();
  const { idle, run, hit, death, rise, actions } = body.clips;
  for (const id of [idle, run, rise]) if (id !== undefined) ids.add(id);
  for (const id of [...(hit ?? []), ...(death ?? [])]) ids.add(id);
  for (const gait of body.gaits ?? []) ids.add(gait.clip);
  for (const action of Object.values(actions)) for (const { clip } of [action, ...(action.others ?? [])]) ids.add(clip);
  return [...ids];
}

function present(wanted: readonly string[] | undefined, has: (clip: string) => boolean, fallback: readonly string[]): readonly string[] {
  const found: readonly string[] = (wanted ?? []).filter(has);
  return found.length > 0 ? found : fallback;
}

function one(wanted: string | undefined, has: (clip: string) => boolean, fallback: string): string {
  return wanted !== undefined && has(wanted) ? wanted : fallback;
}

function gaitsOf(body: RigPrivateBody, has: (clip: string) => boolean, fallback: readonly RigGait[]): readonly RigGait[] {
  const gaits: readonly RigGait[] | undefined = body.gaits;
  return gaits !== undefined && gaits.every((gait: RigGait): boolean => has(gait.clip)) ? gaits : fallback;
}

function strikesOf(wanted: RigPrivateClip, has: (clip: string) => boolean): RigActionClip | null {
  const found: RigStrikeClip[] = [wanted, ...(wanted.others ?? [])].filter((strike: RigStrikeClip): boolean => has(strike.clip));
  const [first, ...others]: RigStrikeClip[] = found;
  if (first === undefined) return null;
  return { clip: first.clip, impactFraction: first.impactFraction, private: null, ...(others.length === 0 ? {} : { others }) };
}

function actionsOf(def: RigDef, body: RigPrivateBody, has: (clip: string) => boolean): Record<string, RigActionClip> {
  const actions: Record<string, RigActionClip> = {};
  for (const [key, entry] of Object.entries(def.clips.actions)) {
    const wanted: RigPrivateClip | undefined = body.clips.actions[key];
    actions[key] = (wanted === undefined ? null : strikesOf(wanted, has)) ?? entry;
  }
  return actions;
}

export function privateRigDef(def: RigDef, body: RigPrivateBody, path: string, has: (clip: string) => boolean): RigDef {
  const clips: RigPrivateBody['clips'] = body.clips;
  return {
    ...def,
    url: path,
    scale: body.scale ?? def.scale,
    yawOffsetDegrees: body.yawOffsetDegrees ?? def.yawOffsetDegrees,
    height: body.height ?? def.height,
    lift: body.lift ?? def.lift,
    kneels: body.kneels === true && clips.rise !== undefined && has(clips.rise),
    ...(body.innerLight === undefined ? {} : { innerLight: body.innerLight }),
    ...(body.gloss === undefined ? {} : { gloss: body.gloss }),
    ...(body.cloth === undefined ? {} : { cloth: body.cloth }),
    gaits: gaitsOf(body, has, def.gaits),
    clips: {
      ...def.clips,
      idle: one(clips.idle, has, def.clips.idle),
      run: one(clips.run, has, def.clips.run),
      hit: present(clips.hit, has, def.clips.hit),
      death: present(clips.death, has, def.clips.death),
      rise: clips.rise !== undefined && has(clips.rise) ? clips.rise : def.clips.rise,
      actions: actionsOf(def, body, has),
    },
  };
}

const files: WeakMap<PrivateAssets, Map<string, Promise<LoadedClipFile | null>>> = new WeakMap();

function fileOf(assets: PrivateAssets, path: string): Promise<LoadedClipFile | null> {
  const known: Map<string, Promise<LoadedClipFile | null>> = files.get(assets) ?? new Map<string, Promise<LoadedClipFile | null>>();
  files.set(assets, known);
  const cached: Promise<LoadedClipFile | null> | undefined = known.get(path);
  if (cached !== undefined) return cached;
  const loading: Promise<LoadedClipFile | null> = loadPrivateFile(assets, path);
  known.set(path, loading);
  return loading;
}

async function clipOf(assets: PrivateAssets, id: string): Promise<PrivateBodyClip | null> {
  const path: string | undefined = assets.manifest.clips.get(id);
  if (path === undefined) return null;
  const file: LoadedClipFile | null = await fileOf(assets, path);
  const clip: AnimationClip | undefined = file?.animations[0];
  if (file === null || clip === undefined) return null;
  const named: AnimationClip = clip.clone();
  named.name = id;
  return { id, clip: named, scene: file.scene };
}

export async function loadPrivateBody(assets: PrivateAssets | null, def: RigDef): Promise<PrivateBodyFiles | null> {
  const body: RigPrivateBody | undefined = def.private;
  if (assets === null || body === undefined) return null;
  const path: string | undefined = assets.manifest.models.get(body.model);
  if (path === undefined) return null;
  const [file, clips]: [LoadedClipFile | null, (PrivateBodyClip | null)[]] = await Promise.all([fileOf(assets, path), Promise.all(privateClipIds(body).map((id: string): Promise<PrivateBodyClip | null> => clipOf(assets, id)))]);
  if (file === null) return null;
  const loaded: PrivateBodyClip[] = clips.filter((clip: PrivateBodyClip | null): clip is PrivateBodyClip => clip !== null);
  const ids: Set<string> = new Set<string>(loaded.map((clip: PrivateBodyClip): string => clip.id));
  return { def: privateRigDef(def, body, path, (clip: string): boolean => ids.has(clip)), body: file, clips: loaded };
}
