import type { LoadedModel } from './loaded-model.ts';
import type { Material, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import { BufferGeometry, Color, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ShorePath, ShoreProp, VoidShore } from '../../sim/content/story-types.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { GroundItem } from '../../sim/world/item-state.ts';
import type { World } from '../../sim/world/types.ts';
import { loadModel } from './character-loader.ts';
import { isTall, resetCutaway, setOccluders, withCutaway } from './prop-cutaway.ts';
import { prepareTrees } from './triangle-tree.ts';
import { carryLook, dressedProp, dressingFor } from './surfaces.ts';
import { weatheredRock } from './rock-weather.ts';
import type { SeaRuins } from './ruin-tide.ts';
import type { ShoreDetail } from './shore-detail.ts';
import { createShoreDetail } from './shore-detail.ts';
import type { ShoreGround } from './shore-ground.ts';
import { createShoreGround } from './shore-ground.ts';
import type { ShoreGrass } from './shore-grass.ts';
import { createShoreGrass } from './shore-grass.ts';
import type { ShoreSpray } from './shore-spray.ts';
import { createShoreSpray, surfRocks } from './shore-spray.ts';
import { SHORE_GUST_TIME, swayed } from './shore-wind.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import { stepFindLight } from './shore-find.ts';
import { inPool } from './shore-pools.ts';
import { toShore } from './shore-place.ts';
import { beforeScene, repeatableHook, sceneOf } from './scene-hooks.ts';
import type { ShoreRise } from './shore-rise.ts';
import { createShoreRise, stepShoreRise, sunkBy } from './shore-rise.ts';
import type { ShorePlace } from './shore-place.ts';
import { wantedPlace } from './shore-place.ts';
import type { PropDressing } from './surfaces.ts';

export const SHORE_PROPS: { readonly dressing: PropDressing } = {
  dressing: { wet: 0.6, ground: 0, gain: 1.35 },
};

export const SHORE_PHONE = {
  clutterBelow: 0.9,
} as const;

export function isClutter(def: PropDef): boolean {
  return def.footprints.length === 0 && def.blockRadius === 0 && def.height < SHORE_PHONE.clutterBelow;
}

export const SHORE_PATH = {
  edge: 0.72,
  feather: 0.1,
  strength: 1,
  faint: 0.8,
  breakEvery: 0.37,
  breakDepth: 0.85,
  widthEvery: 0.23,
  widthSpread: 0.45,
  edgeEvery: 1.9,
  edgeSpread: 0.24,
  edgeTwist: 5.3,
  widthPhase: 4.1,
  breakFrom: 0.35,
  breakTo: 0.9,
  noise: { fast: 1.7, slow: 0.63, phase: 1.3 },
  start: 1,
  fadeIn: 5,
  fadeOut: 12,
  wave: 0.11,
} as const;

export const SHORE_RUBBLE = {
  every: 0.42,
  keep: 0.85,
  groupEvery: 0.23,
  groupPhase: 2.6,
  groupFrom: 0.52,
  groupTo: 0.74,
  sunk: 0.34,
  outside: 0.75,
  inside: 0.1,
  scaleFrom: 0.45,
  scaleTo: 1.9,
  turns: 360,
  seed: { a: 12.9898, b: 78.233, c: 43758.5453 },
} as const;

export interface PathStone {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly rotationDegrees: number;
  readonly scale: number;
}

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function wobble(t: number): number {
  return 0.5 + 0.5 * Math.sin(t * SHORE_PATH.noise.fast) * Math.sin(t * SHORE_PATH.noise.slow + SHORE_PATH.noise.phase);
}

export function pathWidth(path: ShorePath, along: number): number {
  return path.width * (1 + SHORE_PATH.widthSpread * (wobble(along * SHORE_PATH.widthEvery + SHORE_PATH.widthPhase) * 2 - 1));
}

export function pathAlpha(across: number, along: number, length: number): number {
  const side: number = Math.abs(across * 2 - 1);
  const ragged: number = SHORE_PATH.edge + SHORE_PATH.edgeSpread * (wobble(along * SHORE_PATH.edgeEvery + Math.round(across) * SHORE_PATH.edgeTwist) * 2 - 1);
  const broken: number = 1 - SHORE_PATH.breakDepth * smoothstep(SHORE_PATH.breakFrom, SHORE_PATH.breakTo, wobble(along * SHORE_PATH.breakEvery));
  const toward: number = SHORE_PATH.faint + (1 - SHORE_PATH.faint) * smoothstep(0, length, along);
  return SHORE_PATH.strength * toward * broken * (1 - smoothstep(ragged - SHORE_PATH.feather, ragged, side)) * smoothstep(0, SHORE_PATH.fadeIn, along) * (1 - smoothstep(length - SHORE_PATH.fadeOut, length, along));
}

export function roadCentre(path: ShorePath | null): (z: number) => number {
  return (z: number): number => (path === null ? 0 : path.sway * Math.sin((z - SHORE_PATH.start) * SHORE_PATH.wave));
}

function chance(n: number, salt: number): number {
  const v: number = Math.sin(n * SHORE_RUBBLE.seed.a + salt * SHORE_RUBBLE.seed.b) * SHORE_RUBBLE.seed.c;
  return v - Math.floor(v);
}

export function pathStones(path: ShorePath): PathStone[] {
  const stones: PathStone[] = [];
  if (path.rubble.length === 0) return stones;
  const count: number = Math.floor(path.length / SHORE_RUBBLE.every);
  for (let index: number = 0; index < count; index += 1) {
    for (const side of [-1, 1]) {
      const n: number = index * 2 + (side > 0 ? 1 : 0);
      const along: number = (index + chance(n, 2)) * SHORE_RUBBLE.every;
      const gathered: number = smoothstep(SHORE_RUBBLE.groupFrom, SHORE_RUBBLE.groupTo, wobble(along * SHORE_RUBBLE.groupEvery + side * SHORE_RUBBLE.groupPhase));
      if (chance(n, 1) >= SHORE_RUBBLE.keep * gathered) continue;
      if (pathAlpha(0.5, along, path.length) <= 0) continue;
      const half: number = (pathWidth(path, along) * SHORE_PATH.edge) / 2;
      const offset: number = -SHORE_RUBBLE.inside + chance(n, 3) * (SHORE_RUBBLE.inside + SHORE_RUBBLE.outside);
      const prop: string = path.rubble[Math.floor(chance(n, 4) * path.rubble.length)] ?? path.rubble[0] ?? '';
      stones.push({ prop, x: path.sway * Math.sin(along * SHORE_PATH.wave) + side * (half + offset), z: SHORE_PATH.start + along, rotationDegrees: chance(n, 5) * SHORE_RUBBLE.turns, scale: SHORE_RUBBLE.scaleFrom + chance(n, 6) * (SHORE_RUBBLE.scaleTo - SHORE_RUBBLE.scaleFrom) });
    }
  }
  return stones;
}

const RADIANS: number = Math.PI / 180;

export interface ShoreProps {
  readonly group: Group;
  readonly ruins: SeaRuins | null;
  readonly ready: Promise<void>;
  setGraphics(preset: GraphicsPreset): void;
  readonly withDetail: <T>(density: number, work: () => T) => T;
  follow(world: World, dt: number): ShorePlace | null;
  risen(): number;
  dispose(): void;
}

function dress(content: Content, def: PropDef, material: Material, owned: Material[]): Material {
  const made: Material = dressedProp(content, def.surfaces, material, dressingFor(SHORE_PROPS.dressing, def));
  if (def.tint === null || !(made instanceof MeshStandardMaterial)) return made;
  const own: MeshStandardMaterial = carryLook(made, made.clone());
  own.color.multiply(new Color(def.tint));
  owned.push(own);
  return own;
}

export function shoreMatrix(placed: ShoreProp, scale: number): Matrix4 {
  return new Matrix4().compose(new Vector3(placed.x, -placed.sink, placed.z), new Quaternion().setFromEuler(new Euler(0, placed.rotationDegrees * RADIANS, 0)), new Vector3(scale, scale, scale));
}

function propWidth(def: PropDef): number {
  const xs: number[] = def.footprints.flat().map((point): number => point.x);
  const zs: number[] = def.footprints.flat().map((point): number => point.z);
  return xs.length === 0 ? Infinity : Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

export interface Placed {
  readonly placed: ShoreProp;
  readonly scale: number;
}

export interface ShoreBatch {
  readonly meshes: readonly InstancedMesh[];
  readonly owned: readonly Material[];
  readonly rocks: readonly MeshStandardMaterial[];
}

export interface RockDetail {
  readonly noise: Texture;
  readonly fine: boolean;
}

function isWeathered(content: Content, def: PropDef, source: Material): boolean {
  return content.surfaces.get(def.surfaces[source.name] ?? '')?.weathered === true;
}

export function instancedProp(content: Content, def: PropDef, model: Object3D, list: readonly Placed[], detail: RockDetail | null = null): ShoreBatch {
  const made: InstancedMesh[] = [];
  const owned: Material[] = [];
  const rocks: MeshStandardMaterial[] = [];
  model.updateMatrixWorld(true);
  model.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const geometry: unknown = node.geometry;
    const source: unknown = node.material;
    if (!(source instanceof MeshStandardMaterial) || !isGeometry(geometry)) return;
    const dressed: Material = dress(content, def, source, owned);
    const sway: number = def.sway ?? 0;
    const tall: boolean = isTall(def.height);
    const weathered: boolean = detail !== null && isWeathered(content, def, source);
    const own: MeshStandardMaterial | null = dressed instanceof MeshStandardMaterial && (tall || sway > 0 || weathered) ? carryLook(dressed, dressed.clone()) : null;
    if (own !== null) owned.push(own);
    const material: Material = own === null ? dressed : swayed(tall ? withCutaway(own, propWidth(def)) : own, sway, def.height);
    if (own !== null && detail !== null && weathered) rocks.push(weatheredRock(own, detail.noise, detail.fine, def.height));
    const mesh: InstancedMesh = new InstancedMesh(geometry, material, list.length);
    list.forEach((item: Placed, index: number): void => {
      mesh.setMatrixAt(index, new Matrix4().multiplyMatrices(shoreMatrix(item.placed, def.scale * item.scale), node.matrixWorld));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    made.push(mesh);
  });
  return { meshes: made, owned, rocks };
}

export function releaseShoreBatch(batch: ShoreBatch): void {
  for (const mesh of batch.meshes) mesh.dispose();
  for (const material of batch.owned) material.dispose();
}

export function findOnShore(world: World, place: ShorePlace): ReadonlyVec2 | null {
  const laid: GroundItem | undefined = world.ground.find((ground: GroundItem): boolean => ground.find !== null);
  return laid === undefined ? null : toShore(place, { x: laid.pos.x - world.shift.x, z: laid.pos.z - world.shift.z });
}

export function createShoreProps(loader: GLTFLoader, content: Content, rules: VoidShore | null, floorHeight: number, phone: boolean): ShoreProps {
  const group: Group = new Group();
  group.visible = false;
  const path: ShorePath | null = rules?.path ?? null;
  const ground: ShoreGround | null = rules === null || rules.ground === null ? null : createShoreGround(content, rules.ground, path, rules.room, phone);
  if (ground !== null) group.add(ground.mesh);
  const raised: Group = new Group();
  group.add(raised);
  const grass: ShoreGrass | null = rules === null || rules.room === null || ground === null ? null : createShoreGrass({ path, room: rules.room, props: rules.props, defs: content.props, centre: roadCentre(path), wet: (x: number, z: number): boolean => inPool(ground.noise, x, z) }, ground.shade, phone);
  if (grass !== null) raised.add(grass.mesh);
  const spray: ShoreSpray | null = rules === null || ground === null ? null : createShoreSpray(surfRocks(rules.props, content.props, ground.noise), ground.noise, phone);
  if (spray !== null) group.add(spray.mesh);
  const rise: ShoreRise = createShoreRise();
  let share: number = -1;
  const occluders: InstancedMesh[] = [];
  const byProp: Map<string, Placed[]> = new Map<string, Placed[]>();
  const strewn: Placed[] = (path === null ? [] : pathStones(path)).map((stone: PathStone): Placed => ({ placed: { prop: stone.prop, x: stone.x, z: stone.z, sink: (content.props.get(stone.prop)?.height ?? 0) * stone.scale * SHORE_RUBBLE.sunk, rotationDegrees: stone.rotationDegrees, scale: stone.scale }, scale: stone.scale }));
  for (const item of [...(rules?.props ?? []).map((placed: ShoreProp): Placed => ({ placed, scale: placed.scale })), ...strewn]) byProp.set(item.placed.prop, [...(byProp.get(item.placed.prop) ?? []), item]);
  const batches: ShoreBatch[] = [];
  const detail: ShoreDetail = createShoreDetail(phone, ground, (): readonly MeshStandardMaterial[] => batches.flatMap((batch: ShoreBatch): readonly MeshStandardMaterial[] => batch.rocks));
  let gone: boolean = false;
  let unhook: (() => void) | null = null;
  const shadeBeforeScene = (): void => {
    if (ground === null || unhook !== null) return;
    const scene: Scene | null = sceneOf(group);
    if (scene !== null) unhook = beforeScene(scene, repeatableHook((renderer: WebGLRenderer): void => {
      ground.shade.bake(renderer);
      ground.mirror.bake(renderer);
    }));
  };
  let shown: boolean = false;
  const loaded: Promise<unknown> = Promise.all(
    [...byProp].map(async ([propId, list]: [string, Placed[]]): Promise<void> => {
      const def: PropDef | undefined = content.props.get(propId);
      if (def === undefined || (phone && isClutter(def))) return;
      const gltf: LoadedModel | null = await loadModel(loader, def.model).catch((): null => null);
      if (gltf === null || gone) return;
      const batch: ShoreBatch = instancedProp(content, def, gltf.scene, list, ground === null ? null : { noise: ground.noise, fine: detail.fine() });
      batches.push(batch);
      ground?.shade.cast(batch.meshes);
      ground?.mirror.cast(batch.meshes);
      for (const mesh of batch.meshes) {
        raised.add(mesh);
        if (isTall(def.height)) occluders.push(mesh);
      }
      prepareTrees(occluders);
      if (shown) setOccluders(occluders);
    }),
  );
  const shadeWhenLoaded = async (): Promise<void> => {
    await loaded;
    if (!gone) shadeBeforeScene();
  };
  const ready: Promise<void> = shadeWhenLoaded();
  return {
    group,
    ruins: ground?.ruins ?? null,
    ready,
    setGraphics(preset: GraphicsPreset): void {
      detail.show(preset.effectsDensity);
      grass?.thin(preset.effectsDensity);
    },
    withDetail: detail.lend,
    follow(world: World, dt: number): ShorePlace | null {
      shadeBeforeScene();
      const risen: number = stepShoreRise(rise, wantedPlace(world), dt);
      const place: ShorePlace | null = rise.place;
      if (risen !== share) {
        share = risen;
        raised.position.y = sunkBy(share);
        ground?.show(share);
        spray?.show(share);
      }
      if (shown !== (place !== null)) setOccluders(place === null ? [] : occluders);
      shown = place !== null;
      group.visible = shown;
      if (place === null) return null;
      ground?.shade.face(place.facing);
      ground?.mirror.face(place.facing);
      ground?.update(world.time);
      if (ground !== null) stepFindLight(ground.find, findOnShore(world, place), dt);
      spray?.update(world.time);
      SHORE_GUST_TIME.value = world.time;
      grass?.follow(toShore(place, { x: world.player.pos.x - world.shift.x, z: world.player.pos.z - world.shift.z }));
      group.position.set(place.at.x + world.shift.x, floorHeight, place.at.z + world.shift.z);
      group.rotation.y = Math.atan2(place.facing.x, place.facing.z);
      return place;
    },
    risen(): number {
      return Math.max(0, share);
    },
    dispose(): void {
      gone = true;
      unhook?.();
      resetCutaway();
      group.removeFromParent();
      for (const batch of batches) releaseShoreBatch(batch);
      grass?.dispose();
      spray?.dispose();
      ground?.dispose();
    },
  };
}
