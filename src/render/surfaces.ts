import type { Material, Texture } from 'three';
import { Color, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Vector2 } from 'three';
import type { Content, PropDef, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { renderBudget, texturePath } from '../mobile/quality.ts';
import { shrinkTexture } from '../mobile/textures.ts';
import type { BitmapTextures } from './bitmap-texture.ts';
import { browserBitmaps, browserImageLoad, createBitmapTextures, fetchedInTurn } from './bitmap-texture.ts';
import { withoutMetal } from '../three-kit/no-metal.ts';
import { assetUrl } from './asset-url.ts';
import type { SharedImage, SharedImages } from './shared-images.ts';
import { createSharedImages } from './shared-images.ts';
import { TEXTURE_SET } from './texture-set.ts';
import { lookOf, PROP_SURFACE, withPropLook } from './prop-surface.ts';
import type { PropLook } from './prop-surface.ts';
import { groundPatchMaterial } from './ground-patch.ts';
import { glowingGround } from './surface-glow.ts';
import { GROUND_FEATHER } from './wet-ground.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import type { FloorSource } from './floor-arrays.ts';
import { floorArraySize } from './floor-arrays.ts';
import { WATER_SHEETS } from './rain-steps.ts';

export const SURFACES = {
  anisotropy: 16,
  heroAnisotropy: 16,
  overlayOffset: -2,
  metalFrom: 0.5,
  matteRoughness: 1,
  groundRoughness: 0.76,
  groundOcclusion: 1.12,
  wetGloss: 0.62,
  bedCutoff: 0.02,
} as const;

export function wetRoughness(roughness: number, wet: number): number {
  return roughness * (1 - SURFACES.wetGloss * Math.min(1, Math.max(0, wet)));
}

export function matte(material: Material): Material {
  if (!(material instanceof MeshStandardMaterial) || material.metalness >= SURFACES.metalFrom) return material;
  material.roughness = Math.max(material.roughness, SURFACES.matteRoughness);
  material.roughnessMap = null;
  material.metalness = 0;
  material.metalnessMap = null;
  return material;
}

export type SurfaceUse = 'solid' | 'ground' | 'overlay' | 'bed' | 'feather';

const textures: Map<string, SharedImage> = new Map<string, SharedImage>();
let turn: Promise<void> = Promise.resolve();
const bitmaps: BitmapTextures = createBitmapTextures(fetchedInTurn(browserBitmaps(), (): Promise<void> => turn), browserImageLoad);
const images: SharedImages = createSharedImages(
  (url: string, loaded: (texture: Texture) => void, failed: () => void): Texture => bitmaps.load(url, loaded, failed),
  (loaded: Texture): void => void shrinkTexture(loaded, renderBudget().maxTextureSize),
);
interface Made {
  readonly surface: string;
  readonly material: MeshStandardMaterial;
  readonly textures: readonly string[];
}

const materials: Map<string, Made> = new Map<string, Made>();
const surfaceTextures: Map<string, Set<string>> = new Map<string, Set<string>>();

function textureKey(path: string, metres: number): string {
  return `${path}@${metres}`;
}

export function surfacePath(path: string): string {
  return texturePath(path, TEXTURE_SET.halfOnly || renderBudget().halfTextures);
}

function loadTexture(path: string, metres: number, colour: boolean): Texture {
  const key: string = textureKey(path, metres);
  const cached: SharedImage | undefined = textures.get(key);
  if (cached !== undefined) return cached.texture;
  const loading: SharedImage = images.use(assetUrl(surfacePath(path)));
  const { texture } = loading;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / metres, 1 / metres);
  texture.anisotropy = SURFACES.anisotropy;
  texture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  textures.set(key, loading);
  return texture;
}

function surfaceTexture(def: SurfaceDef, path: string, colour: boolean): Texture {
  const owned: Set<string> = surfaceTextures.get(def.id) ?? new Set<string>();
  owned.add(textureKey(path, def.metres));
  surfaceTextures.set(def.id, owned);
  return loadTexture(path, def.metres, colour);
}

async function wholeTextures(keys: ReadonlySet<string>): Promise<boolean> {
  const found: readonly boolean[] = await Promise.all([...keys].map((key: string): Promise<boolean> => textures.get(key)?.whole() ?? Promise.resolve(true)));
  return found.every((whole: boolean): boolean => whole);
}

export function surfacesAfter(first: Promise<unknown>): void {
  turn = Promise.allSettled([first]).then((): void => undefined);
}

export function surfacesWhole(ids: Iterable<string>): Promise<boolean> {
  const keys: Set<string> = new Set<string>();
  for (const id of ids) for (const key of surfaceTextures.get(id) ?? []) keys.add(key);
  return wholeTextures(keys);
}

export async function floorSources(defs: readonly SurfaceDef[]): Promise<FloorSource[]> {
  const made: FloorSource[] = defs.map((def: SurfaceDef): FloorSource => ({ colour: surfaceTexture(def, def.color, true), normal: def.normal === null ? null : surfaceTexture(def, def.normal, false), orm: def.orm === null ? null : surfaceTexture(def, def.orm, false) }));
  const keys: string[] = defs.flatMap((def: SurfaceDef): string[] => [def.color, def.normal, def.orm].filter((path: string | null): path is string => path !== null).map((path: string): string => textureKey(path, def.metres)));
  await wholeTextures(new Set<string>(keys));
  return made;
}

export function floorArraySizeNow(): number {
  return floorArraySize(renderBudget().halfTextures, renderBudget().maxTextureSize);
}

export function floorRoughness(def: SurfaceDef, wet: number): number {
  return wetRoughness(Math.max(def.roughness, SURFACES.groundRoughness), wet);
}

export function metalSurface(def: SurfaceDef): boolean {
  return def.metalness >= SURFACES.metalFrom;
}

export function surfaceColourMap(def: SurfaceDef): Texture {
  return surfaceTexture(def, def.color, true);
}

export function surfaceNormalMap(def: SurfaceDef): Texture | null {
  return def.normal === null ? null : surfaceTexture(def, def.normal, false);
}

export function surfaceMaterial(def: SurfaceDef, use: SurfaceUse, wet: number = 0, paved: boolean = false): MeshStandardMaterial {
  const key: string = `${def.id}:${use}${wet > 0 ? `:wet${wet}` : ''}${paved ? ':paved' : ''}`;
  const cached: Made | undefined = materials.get(key);
  if (cached !== undefined) return cached.material;
  const orm: Texture | null = def.orm === null ? null : surfaceTexture(def, def.orm, false);
  const metal: boolean = def.metalness >= SURFACES.metalFrom;
  const made: MeshStandardMaterial = new MeshStandardMaterial({
    name: key,
    color: new Color(def.tint),
    map: surfaceTexture(def, def.color, true),
    normalMap: def.normal === null ? null : surfaceTexture(def, def.normal, false),
    normalScale: new Vector2(def.normalScale, def.normalScale),
    aoMap: orm,
    aoMapIntensity: use === 'solid' ? 1 : SURFACES.groundOcclusion,
    roughnessMap: metal ? orm : null,
    metalnessMap: metal ? orm : null,
    roughness: use !== 'solid' && !metal ? floorRoughness(def, wet) : wetRoughness(metal ? def.roughness : Math.max(def.roughness, SURFACES.matteRoughness), wet),
    metalness: metal ? def.metalness : 0,
    vertexColors: use !== 'solid',
  });
  if (use !== 'solid') glowingGround(made, wet, def.glow, WATER_SHEETS.has(def.id), paved);
  patchZoneBounceMaterial(made);
  if (use !== 'solid') {
    patchZoneLightMaterial(made);
    withoutMetal(made);
  }
  if (use === 'feather') made.defines = { ...made.defines, [GROUND_FEATHER.define]: '' };
  if (use === 'overlay' || use === 'bed' || use === 'feather') {
    made.transparent = true;
    made.depthWrite = use !== 'overlay';
    made.alphaTest = use === 'overlay' ? 0 : SURFACES.bedCutoff;
    made.polygonOffset = use !== 'feather';
    made.polygonOffsetFactor = SURFACES.overlayOffset;
    made.polygonOffsetUnits = SURFACES.overlayOffset;
  }
  const used: string[] = [def.color, def.normal, def.orm].filter((path: string | null): path is string => path !== null).map((path: string): string => textureKey(path, def.metres));
  materials.set(key, { surface: def.id, material: made, textures: used });
  return made;
}

export interface PropDressing {
  readonly wet: number;
  readonly ground: number;
  readonly lift?: boolean;
  readonly patch?: boolean;
  readonly gain?: number;
  readonly sink?: number;
}

function gainOf(dressing: PropDressing): number {
  return dressing.gain ?? 1;
}

function paintKey(dressing: PropDressing): string {
  return `${gainOf(dressing) === 1 ? '' : `:gain${gainOf(dressing)}`}${dressing.sink === undefined ? '' : `:sink${dressing.sink}`}`;
}

function sinkOf(dressing: PropDressing): Pick<PropLook, 'sink'> {
  return dressing.sink === undefined ? {} : { sink: dressing.sink };
}

export function dressingFor(dressing: PropDressing, def: Pick<PropDef, 'gain' | 'sink'> | undefined): PropDressing {
  if (def === undefined || (def.gain === undefined && def.sink === undefined)) return dressing;
  return { ...dressing, gain: gainOf(dressing) * (def.gain ?? 1), ...(def.sink === undefined ? {} : { sink: def.sink }) };
}

export function propDressing(zone: ZoneDef): PropDressing {
  return { wet: zone.weather.wet, ground: zone.floorHeight, lift: zone.kind !== 'void' };
}

export function looseDressing(zone: ZoneDef): PropDressing {
  return { wet: zone.weather.wet, ground: zone.floorHeight - PROP_SURFACE.contactHeight, lift: zone.kind !== 'void' };
}

export function propSurfaceMaterial(def: SurfaceDef, dressing: PropDressing): MeshStandardMaterial {
  const lift: boolean = dressing.lift === true;
  const key: string = `${def.id}:prop:${dressing.wet}:${dressing.ground}:${lift ? 'lift' : 'flat'}${dressing.patch === true ? ':patch' : ''}${paintKey(dressing)}`;
  const cached: Made | undefined = materials.get(key);
  if (cached !== undefined) return cached.material;
  const made: MeshStandardMaterial = surfaceMaterial(def, 'solid').clone();
  made.name = key;
  made.color.multiplyScalar(gainOf(dressing));
  withPropLook(made, { tileMetres: def.metres, wet: dressing.wet, ground: dressing.ground, lift, ...sinkOf(dressing), ...(def.gem === undefined ? {} : { gem: def.gem }) });
  patchZoneBounceMaterial(made);
  if (dressing.patch === true) groundPatchMaterial(made, def);
  withoutMetal(made);
  const used: string[] = [def.color, def.normal, def.orm].filter((path: string | null): path is string => path !== null).map((path: string): string => textureKey(path, def.metres));
  materials.set(key, { surface: def.id, material: made, textures: used });
  return made;
}

const ownLooks: WeakMap<MeshStandardMaterial, Map<string, MeshStandardMaterial>> = new WeakMap<MeshStandardMaterial, Map<string, MeshStandardMaterial>>();

export function carryLook(from: MeshStandardMaterial, to: MeshStandardMaterial): MeshStandardMaterial {
  const look: PropLook | undefined = lookOf(from);
  return withoutMetal(patchZoneBounceMaterial(look === undefined ? to : withPropLook(to, look)));
}

function propFinish(material: MeshStandardMaterial): void {
  if (material.userData['heroSurface'] !== true) {
    matte(material);
    return;
  }
  for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
    if (map === null) continue;
    const generate: boolean = map.mipmaps.length === 0;
    if (map.anisotropy === SURFACES.heroAnisotropy && map.minFilter === LinearMipmapLinearFilter && map.magFilter === LinearFilter && map.generateMipmaps === generate) continue;
    map.anisotropy = SURFACES.heroAnisotropy;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.generateMipmaps = generate;
    map.needsUpdate = true;
  }
}

export function dressedProp(content: Content, dress: Readonly<Record<string, string>>, material: Material, dressing: PropDressing): Material {
  const surfaceId: string | undefined = dress[material.name];
  const def: SurfaceDef | undefined = surfaceId === undefined ? undefined : content.surfaces.get(surfaceId);
  if (def !== undefined) return propSurfaceMaterial(def, dressing);
  if (!(material instanceof MeshStandardMaterial)) return material;
  const lift: boolean = dressing.lift === true;
  const key: string = `${dressing.wet}:${dressing.ground}:${lift ? 'lift' : 'flat'}${paintKey(dressing)}`;
  const known: Map<string, MeshStandardMaterial> = ownLooks.get(material) ?? new Map<string, MeshStandardMaterial>();
  ownLooks.set(material, known);
  const cached: MeshStandardMaterial | undefined = known.get(key);
  if (cached !== undefined) return cached;
  const own: MeshStandardMaterial = patchZoneBounceMaterial(withPropLook(material.clone(), { tileMetres: null, wet: dressing.wet, ground: dressing.ground, lift, ...sinkOf(dressing) }));
  propFinish(own);
  withoutMetal(own);
  own.color.multiplyScalar(gainOf(dressing));
  known.set(key, own);
  return own;
}

export function dressed(content: Content, dress: Readonly<Record<string, string>>, material: Material, wet: number = 0): Material {
  const surfaceId: string | undefined = dress[material.name];
  const def: SurfaceDef | undefined = surfaceId === undefined ? undefined : content.surfaces.get(surfaceId);
  return def === undefined ? matte(material) : surfaceMaterial(def, 'solid', wet);
}

export async function preloadSurfaces(content: Content, ids: ReadonlySet<string>): Promise<void> {
  for (const id of ids) {
    const def: SurfaceDef | undefined = content.surfaces.get(id);
    if (def !== undefined) surfaceMaterial(def, 'solid');
  }
  await surfacesWhole(ids);
}

export function keptTextureKeys(materialTextures: readonly (readonly string[])[], surfaceOwned: ReadonlyMap<string, ReadonlySet<string>>, keep: ReadonlySet<string>): Set<string> {
  const kept: Set<string> = new Set<string>(materialTextures.flat());
  for (const id of keep) for (const key of surfaceOwned.get(id) ?? []) kept.add(key);
  return kept;
}

export function releaseSurfaces(keep: ReadonlySet<string>): void {
  for (const [key, made] of materials) {
    if (keep.has(made.surface)) continue;
    made.material.dispose();
    materials.delete(key);
  }
  const used: Set<string> = keptTextureKeys([...materials.values()].map((made: Made): readonly string[] => made.textures), surfaceTextures, keep);
  for (const id of surfaceTextures.keys()) if (!keep.has(id)) surfaceTextures.delete(id);
  for (const [key, loading] of textures) {
    if (used.has(key)) continue;
    loading.texture.dispose();
    textures.delete(key);
  }
}
