import type { LoadedModel } from './loaded-model.ts';
import { buildCrusher } from './ore-crusher.ts';
import { buildForge } from './lava-forge.ts';
import { buildWindBell } from './wind-bell.ts';
import { returnLightSlots, showLightSlots, takeLightSlots, withLightSlots, zoneLamps } from './zone-light-slots.ts';
import { buildMill } from './yard-mill.ts';
import { buildGate } from './road-gates.ts';
import { buildVaults } from './seal-vaults.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { streetWalls } from './street-walls.ts';
import type { CaveAir } from './cave-air.ts';
import { createCaveAir } from './cave-air.ts';
import { requestLandscape } from './landscape.ts';
import { horizonHeight, horizons, type Horizon } from './horizons.ts';
import { caveDark } from './cave-lid.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { CaveWalls } from './cave-walls.ts';
import { buildCaveWalls } from './cave-walls.ts';
import { createVerges } from './verges.ts';
import { liftAt, useTerrain } from './terrain-lift.ts';
import { propCell } from './prop-cells.ts';
import { addStanding } from '../three-kit/still-group.ts';
import type { StillCells } from './still-cells.ts';
import { stillCellsIn } from './still-cells.ts';
import { claimCutaway, isTall, resetCutaway, withCutaway } from './prop-cutaway.ts';
import type { FadeSet } from './prop-fade.ts';
import { claimFade, createFadeSet, fadeGeometry, fadeTargets, resetFade, setFadeTargets, withFade } from './prop-fade.ts';
import type { Material, MeshBasicMaterial, Object3D, PointLight, Scene, WebGLRenderer } from 'three';
import { BufferGeometry, Color, Euler, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector2, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DEFAULT_FIRES } from '../../sim/content/parse-weather.ts';
import type { ZoneFires } from '../../sim/content/road-types.ts';
import type { Content, PropCache, PropDef, PropLight, ZoneDef, ZoneProp, ZoneScatter } from '../../sim/content/types.ts';
import type { AwningWind, PropWind } from '../../sim/content/zone-types.ts';
import { zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { floorAt } from '../../sim/nav/terrain.ts';
import { allHold } from '../../sim/world/conditions.ts';
import type { World } from '../../sim/world/types.ts';
import { forgetModel, loadModel } from './character-loader.ts';
import type { TerrainSight } from './terrain-sight.ts';
import { createTerrainSight } from './terrain-sight.ts';
import { buildGround, GROUND_ORDER, prepareGround } from './ground.ts';
import type { MistWallView } from './mist-wall.ts';
import { buildMistWall } from './mist-wall.ts';
import type { FloorDialView } from './floor-dial.ts';
import { createFloorDial } from './floor-dial.ts';
import type { LightBeams } from './light-beam.ts';
import { createLightBeams } from './light-beam.ts';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import type { QualityName } from '../mobile/quality.ts';
import type { Ground } from './ground.ts';
import type { PropDressing } from './surfaces.ts';
import { carryLook, dressedProp, dressingFor, looseDressing, preloadSurfaces, propDressing, releaseSurfaces, surfaceMaterial } from './surfaces.ts';
import { GROUND_FILM } from './ground-film.ts';
import { withPatchShares } from './ground-patch.ts';
import { sunkBy } from './ground-terrain.ts';
import { floatsOnWater } from './still-steps.ts';
import { tintProp } from './prop-tint.ts';
import { preloadNearby } from './near-preload.ts';
import type { TurnGate } from './paced-work.ts';
import { browserPacer, workPaced } from './paced-work.ts';
import { appearance, fadeWholeProp, placeHash, staticPlacements } from './zone-placements.ts';
import { momentSurfaces, possibleZoneModels, zoneResources } from './zone-assets.ts';
import { QUALITY_TIERS, renderBudget } from '../mobile/quality.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import type { LifeEvent, LifeView } from './life-view.ts';
import { createLifeView, lifeDensity } from './life-view.ts';
import { LIFE } from './life-data.ts';
import { placesFor } from './life-kinds.ts';
import type { TunnelRoofs } from './tunnel-roofs.ts';
import { createTunnelRoofs } from './tunnel-roofs.ts';
import type { PropFloatUpdate } from './prop-float.ts';
import { createPropFloat } from './prop-float.ts';
import { GLOW_CLOCK, tickGlow } from './surface-glow.ts';
import type { LavaFalls } from './lava-falls.ts';
import { buildLavaFalls } from './lava-falls.ts';
import type { Embers } from './embers.ts';
import { createEmbers } from './embers.ts';
import { createCampSmoke } from './camp-smoke.ts';
import type { CampSmoke } from './camp-smoke.ts';
import { createAwningFlutter, hangsInWind } from './awning-flutter.ts';
import type { AwningFlutter } from './awning-flutter.ts';
import { windAt } from './rain.ts';
import type { LiddedPlacement, LiddedProps } from './lidded-props.ts';
import { createLiddedProps } from './lidded-props.ts';
import { flamePoint, lightLevel, lightPoint } from './prop-lights.ts';
import { flameProfile, type FlameSite } from './torch-flames.ts';
import type { ZoneBounce } from './zone-bounce.ts';
import { createZoneBounce, patchZoneBounceMaterial } from './zone-bounce.ts';
import { stepFires } from './fires-catch.ts';
import type { ZoneLightBake } from './zone-light-bake.ts';
import { createZoneLightBake } from './zone-light-bake.ts';
import { buildShoreView } from './shore-view.ts';
import type { ViewFocus, ZoneView } from './zone-view-types.ts';

export const ZONE_VIEW = {
  abyssDepth: -1.06,
  abyssMargin: 160,
  lightFadeBand: 7,
  appearRate: 2.4,
  settledWithin: 0.004,
} as const;

interface Placement {
  readonly matrix: Matrix4;
}

interface Batch {
  readonly model: string;
  readonly prop: string;
  readonly horizon?: Horizon;
  readonly awning?: AwningPlacement;
  readonly castShadow: boolean;
  readonly list: Placement[];
}

interface PlacedWind {
  readonly index: number;
  readonly effect: PropWind;
}

interface AwningPlacement {
  readonly def: AwningWind;
  readonly yaw: number;
}

interface MovingAwning {
  readonly flutter: AwningFlutter;
  readonly windX: number;
  readonly windZ: number;
}

interface Conditional {
  readonly placed: ZoneProp;
  readonly wanted: (world: World) => boolean;
  readonly def: PropDef;
  readonly materials: MeshStandardMaterial[];
  object: Object3D | null;
  shown: number;
  on: boolean | null;
}

interface Source {
  readonly point: Vector3;
  readonly flame: Vector3 | null;
  readonly flameSite: FlameSite | null;
  readonly color: Color;
  readonly intensity: number;
  readonly distance: number;
  readonly decay: number;
  readonly form: PropLight['form'];
  readonly phase: number;
  readonly conditional: Conditional | null;
  score: number;
}

export type { ViewFocus, ZoneView } from './zone-view-types.ts';

const DEGREES: number = Math.PI / 180;

function loosePlacement(def: PropDef): boolean {
  return def.footprints.length === 0 && def.blockRadius === 0 && !def.shadow && def.light === null && !isTall(def.height) && !def.occluder;
}

function meshParts(scene: Object3D): { readonly geometry: BufferGeometry; readonly matrix: Matrix4 }[] {
  const parts: { readonly geometry: BufferGeometry; readonly matrix: Matrix4 }[] = [];
  scene.traverse((object: Object3D): void => {
    if (object instanceof Mesh && isGeometry(object.geometry)) parts.push({ geometry: object.geometry, matrix: object.matrixWorld });
  });
  return parts;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function transform(x: number, y: number, z: number, yaw: number, scale: number, rise: number = 1): Matrix4 {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, yaw, 0)), new Vector3(scale, scale * rise, scale));
}

export function fightsInto(world: World, out: Vec2[]): Vec2[] {
  out.length = 0;
  for (const monster of world.monsters) {
    if (monster.alive && monster.aggro) out.push(monster.pos);
  }
  return out;
}

export async function preloadZones(loader: GLTFLoader, content: Content, zones: readonly ZoneDef[], gate: TurnGate, live: () => boolean): Promise<void> {
  await preloadNearby(zoneResources(content, zones), {
    gate,
    live,
    model: (path: string): Promise<LoadedModel> => loadModel(loader, path, gate, undefined, 'background'),
    surface: (id: string): Promise<void> => preloadSurfaces(content, new Set([id])),
  });
}

export function releaseOtherZones(content: Content, kept: ReadonlySet<ZoneDef>): void {
  const { models, surfaces } = zoneResources(content, kept);
  for (const surface of momentSurfaces(content)) surfaces.add(surface);
  releaseSurfaces(surfaces);
  for (const zone of content.zones.values()) {
    if (kept.has(zone)) continue;
    for (const model of possibleZoneModels(content, zone)) if (!models.has(model)) forgetModel(model);
  }
}

function lightSource(def: Pick<PropDef, 'model' | 'scale'>, light: PropLight, fires: ZoneFires, x: number, y: number, z: number, yaw: number, conditional: Conditional | null): Source {
  const color: Color = new Color(light.color);
  const flame: Vector3 | null = flamePoint(light, x, y, z, yaw);
  const flameSite: FlameSite | null =
    flame !== null && light.form === 'flame'
      ? { point: flame, color, ...flameProfile(def, light), ...(conditional === null ? {} : { shown: (): number => conditional.shown }) }
      : null;
  const burns: ZoneFires = light.form === 'beam' ? DEFAULT_FIRES : fires;
  return { point: lightPoint(light, x, y, z, yaw), flame, flameSite, color, intensity: light.intensity * burns.gain, distance: light.distance * burns.reach, decay: light.decay, form: light.form, phase: placeHash(x, z, 1) * 40, conditional, score: 0 };
}

function standardMaterials(value: unknown): MeshStandardMaterial[] {
  if (value instanceof MeshStandardMaterial) return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((entry: unknown): entry is MeshStandardMaterial => entry instanceof MeshStandardMaterial);
}

function propWidth(def: PropDef): number {
  const points: readonly ReadonlyVec2[] = def.footprints.flat();
  if (points.length === 0) return Infinity;
  const xs: number[] = points.map((point: ReadonlyVec2): number => point.x);
  const zs: number[] = points.map((point: ReadonlyVec2): number => point.z);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
}

export function backdropPlane(width: number, depth: number): PlaneGeometry {
  const shape = new PlaneGeometry(width + ZONE_VIEW.abyssMargin, depth + ZONE_VIEW.abyssMargin);
  const positions = shape.getAttribute('position');
  const uv = shape.getAttribute('uv');
  for (let i = 0; i < positions.count; i++) uv.setXY(i, positions.getX(i) + width / 2, depth / 2 - positions.getY(i));
  shape.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.count * 3).fill(0.54), 3));
  return shape;
}

function backdropMaterial(content: Content, zone: ZoneDef): MeshStandardMaterial | null {
  const surface = zone.terrain === null || zone.outside === null ? undefined : content.surfaces.get(zone.outside.surface);
  if (surface === undefined) return null;
  return surfaceMaterial(surface, 'ground', zone.weather.wet);
}

function lightShare(cutoff: number, score: number): number {
  return cutoff === Number.POSITIVE_INFINITY ? 1 : Math.min(1, Math.max(0, (cutoff - score) / ZONE_VIEW.lightFadeBand));
}

export async function buildZoneView(loader: GLTFLoader, content: Content, zone: ZoneDef, scene: Scene, quality: QualityName, renderer: WebGLRenderer | null = null): Promise<ZoneView> {
  const commitLandscape = requestLandscape(zone, quality === 'mobile');
  if (zone.kind === 'void') return buildShoreView(loader, content, zone, scene, quality, commitLandscape);
  const placements: Map<string, Batch> = new Map<string, Batch>();
  const latePlacements: Map<string, Batch> = new Map<string, Batch>();
  const group: Group = new Group();
  const still: StillCells = stillCellsIn(group);
  const sources: Source[] = [];
  const floating: PropFloatUpdate[] = [];
  const smokeFires: Vector3[] = [];
  const awnings: MovingAwning[] = [];
  const conditionals: Conditional[] = [];
  const tintedMaterials: MeshStandardMaterial[] = [];
  const occluders: Object3D[] = [];
  const fadeSets: FadeSet[] = [];
  const fadeGeometries: BufferGeometry[] = [];
  const fadeFor = (material: Material): Material => {
    if (!(material instanceof MeshStandardMaterial)) return material;
    const own: MeshStandardMaterial = carryLook(material, material.clone());
    tintedMaterials.push(own);
    return withFade(own);
  };
  const cutFor = (def: PropDef | undefined, material: Material): Material => {
    if (def === undefined || !isTall(def.height) || fadeWholeProp(def.model, def.occluder) || !(material instanceof MeshStandardMaterial)) return material;
    const own: MeshStandardMaterial = carryLook(material, material.clone());
    tintedMaterials.push(own);
    return withCutaway(own, propWidth(def));
  };
  let lightsVersion: number = 0;

  const dressing: PropDressing = propDressing(zone);
  const loose: PropDressing = looseDressing(zone);
  const scattered: Set<string> = new Set<string>(zone.scatter.flatMap((rule: ZoneScatter): readonly string[] => rule.props));
  const finish = (def: PropDef | undefined, material: Material): Material => {
    if (def === undefined || def.tint === null || !(material instanceof MeshStandardMaterial)) return material;
    const own: MeshStandardMaterial = tintProp(carryLook(material, material.clone()), def.tint);
    tintedMaterials.push(own);
    return own;
  };

  const place = (propId: string, x: number, y: number, z: number, yaw: number, castShadow: boolean, size: number = 1, wind?: PlacedWind): void => {
    const def: PropDef | undefined = content.props.get(propId);
    if (def === undefined) return;
    const casts: boolean = castShadow && def.shadow;
    const target: Map<string, Batch> = loosePlacement(def) ? latePlacements : placements;
    const awning: AwningPlacement | undefined = wind?.effect.form === 'awning' ? { def: wind.effect, yaw } : undefined;
    const look = appearance(def.model, def.scale * size, x, z);
    const key: string = wind?.effect.form === 'awning' ? `awning:${wind.index}` : `${propId}:${look.model}:${String(casts)}:${propCell(x, z)}`;
    const batch: Batch = target.get(key) ?? { prop: propId, model: look.model, castShadow: casts, list: [], ...(awning === undefined ? {} : { awning }) };
    const lifted: number = y + liftAt(zone, x, z);
    batch.list.push({ matrix: transform(x, lifted, z, yaw, look.scale) });
    target.set(key, batch);
    if (def.light === null) return;
    const source: Source = lightSource({ model: def.model, scale: def.scale * size }, def.light, zone.fires, x, lifted, z, yaw, null);
    sources.push(source);
    if (wind?.effect.form === 'smoke' && source.flame !== null) smokeFires.push(source.flame);
  };

  useTerrain(zone, content.props);
  const mill = await buildMill(loader, content, zone, group);
  const crusher = await buildCrusher(loader, content, zone, group);
  const forge = await buildForge(loader, content, zone, group);
  if (crusher) for (const lamp of crusher.lamps) sources.push({ ...lamp, get intensity(): number { return lamp.intensity; }, flame: null, flameSite: null, form: 'glow', phase: 0, conditional: null, score: 0 });
  if (forge) for (const lamp of forge.lamps) sources.push({ ...lamp, get intensity(): number { return lamp.intensity; }, flame: null, flameSite: null, form: 'glow', phase: 0, conditional: null, score: 0 });
  const bell = await buildWindBell(loader, content, zone, group);
  if (bell) for (const lamp of bell.lamps) sources.push({ ...lamp, flame: null, flameSite: null, form: 'glow', phase: 0, conditional: null, score: 0 });
  const gate = await buildGate(loader, content, zone, group);
  const vaults = await buildVaults(loader, content, zone, group);
  for (const lamp of vaults.lamps) sources.push({ ...lamp, get intensity(): number { return lamp.intensity; }, flame: null, flameSite: null, form: 'glow', phase: 0, conditional: null, score: 0 });
  const verges = createVerges(zone, quality === 'mobile');
  for (const patch of verges?.patches ?? []) {
    group.add(patch.mesh);
    if (patch.roots !== null) group.add(patch.roots);
  }
  if (renderer !== null) await prepareGround(content, zone);
  const ground: Ground = buildGround(content, zone);
  addStanding(still, group, ground.meshes, ground.moving);
  if (renderer !== null) {
    await ground.prepare(renderer);
    await browserPacer().next();
  }
  const walls: CaveWalls | null = await buildCaveWalls(content, zone, dressing, renderer === null ? null : browserPacer(), QUALITY_TIERS[quality].shadows);
  for (const mesh of walls?.meshes ?? []) still.add(mesh);
  const behindWall = (x: number, z: number): boolean => walls !== null && !floorAt(zone, x, z);
  const falls: LavaFalls = buildLavaFalls(content, zone);
  group.add(falls.group);
  const terrainSight: TerrainSight | null = createTerrainSight(zone);
  if (terrainSight !== null) for (const mesh of ground.meshes) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) withCutaway(material);
  const authored: boolean = floorOf(zone) === undefined;
  for (const piece of staticPlacements(content, zone, renderBudget().barrierRows)) if (!behindWall(piece.x, piece.z) && !floatsOnWater(content, zone, piece)) place(piece.prop, piece.x, (authored ? 0 : -0.68) - sunkBy(zone, piece.x, piece.z), piece.z, piece.yaw, piece.castShadow, piece.size);
  const showWhen = (prop: ZoneProp, def: PropDef, wanted: (world: World) => boolean): void => {
    const conditional: Conditional = { placed: prop, wanted, def, materials: [], object: null, shown: 0, on: null };
    conditionals.push(conditional);
    if (def.light !== null) sources.push(lightSource(def, def.light, zone.fires, prop.x, prop.y + liftAt(zone, prop.x, prop.z), prop.z, prop.rotationDegrees * DEGREES, conditional));
  };
  const lidded: LiddedPlacement[] = [];
  zone.props.forEach((prop: ZoneProp, index: number): void => {
    const def: PropDef | undefined = content.props.get(prop.prop);
    if (def === undefined) return;
    const cache: PropCache | null = def.cache;
    if (prop.when.length === 0 && cache === null && def.lid !== null) {
      const lifted: number = prop.y + liftAt(zone, prop.x, prop.z);
      lidded.push({ def, lid: def.lid, x: prop.x, y: lifted, z: prop.z, yaw: prop.rotationDegrees * DEGREES });
      if (def.light !== null) sources.push(lightSource(def, def.light, zone.fires, prop.x, lifted, prop.z, prop.rotationDegrees * DEGREES, null));
      return;
    }
    if (prop.when.length === 0 && cache === null) {
      place(prop.prop, prop.x, prop.y, prop.z, prop.rotationDegrees * DEGREES, true, 1, prop.wind === undefined ? undefined : { index, effect: prop.wind });
      return;
    }
    showWhen(prop, def, (world: World): boolean => allHold(world, prop.when) && !world.cachesOpened.includes(index));
    const opened: PropDef | undefined = cache?.opened === null || cache?.opened === undefined ? undefined : content.props.get(cache.opened);
    if (opened !== undefined) showWhen({ ...prop, prop: opened.id }, opened, (world: World): boolean => allHold(world, prop.when) && world.cachesOpened.includes(index));
  });

  const ranked: Source[] = [...sources];

  const addScenery = (horizon: Horizon, key: string, rise: number): void => {
    const batch: Batch = placements.get(key) ?? { prop: horizon.model, model: horizon.model, horizon, castShadow: horizon.foreground, list: [] };
    batch.list.push({ matrix: transform(horizon.x, horizonHeight(zone, horizon), horizon.z, horizon.yaw, horizon.scale, rise) });
    placements.set(key, batch);
  };
  for (const horizon of horizons(zone)) addScenery(horizon, horizon.model, 1);
  for (const piece of streetWalls(zone)) if ((!mill || !mill.covers(piece)) && (!crusher || !crusher.covers(piece))) addScenery(piece, `${piece.model}:${propCell(piece.x, piece.z)}`, piece.rise);
  const loaded: [Batch, LoadedModel][] = await Promise.all(
    [...placements.values()].map(async (batch: Batch): Promise<[Batch, LoadedModel]> => {
      return [batch, await loadModel(loader, batch.model)];
    }),
  );

  const looks: Map<string, Material> = new Map<string, Material>();
  const addBatch = (batch: Batch, gltf: LoadedModel): void => {
    const propId: string = batch.prop;
    const list: Placement[] = batch.list;
    const def: PropDef | undefined = content.props.get(propId);
    const dress: Readonly<Record<string, string>> = batch.horizon?.surfaces ?? def?.surfaces ?? {};
    gltf.scene.updateMatrixWorld(true);
    const fades: FadeSet | null = batch.horizon === undefined && def !== undefined && fadeWholeProp(def.model, def.occluder) ? createFadeSet(list.map((placement: Placement): Matrix4 => placement.matrix), meshParts(gltf.scene)) : null;
    if (fades !== null) fadeSets.push(fades);
    gltf.scene.traverse((object: Object3D): void => {
      if (!(object instanceof Mesh)) return;
      const geometry: unknown = object.geometry;
      const material: unknown = object.material;
      if (!(material instanceof MeshStandardMaterial) || !isGeometry(geometry)) return;
      const lookKey: string = `${propId}:${object.uuid}`;
      let look: Material | undefined = looks.get(lookKey);
      if (look === undefined) {
        const patch: boolean = def?.groundPatch === true;
        const base: PropDressing = patch || scattered.has(propId) ? loose : dressing;
        const surface: Material = dressedProp(content, dress, material, dressingFor(patch ? { ...base, patch } : base, def));
        if (batch.horizon?.foreground === true && surface instanceof MeshStandardMaterial) {
          const own: MeshStandardMaterial = carryLook(surface, surface.clone());
          tintedMaterials.push(own);
          look = withCutaway(own);
        } else {
          look = fades === null ? cutFor(def, finish(def, surface)) : fadeFor(finish(def, surface));
        }
      }
      looks.set(lookKey, look);
      if (def?.groundPatch === true) withPatchShares(geometry);
      const awning: AwningPlacement | undefined = batch.awning;
      const flutter: AwningFlutter | null = awning !== undefined && hangsInWind(material.name, awning.def) ? createAwningFlutter(geometry, awning.def) : null;
      if (flutter !== null && awning !== undefined) awnings.push({ flutter, windX: Math.sin(awning.yaw), windZ: Math.cos(awning.yaw) });
      const shape: BufferGeometry = flutter?.geometry ?? (fades === null ? geometry : fadeGeometry(geometry, fades));
      if (fades !== null) fadeGeometries.push(shape);
      const instanced: InstancedMesh = new InstancedMesh(shape, look, list.length);
      list.forEach((placement: Placement, index: number): void => {
        instanced.setMatrixAt(index, new Matrix4().multiplyMatrices(placement.matrix, object.matrixWorld));
      });
      instanced.instanceMatrix.needsUpdate = true;
      instanced.castShadow = batch.castShadow;
      instanced.receiveShadow = true;
      if (def?.groundPatch === true && look.transparent) instanced.renderOrder = GROUND_FILM.order;
      instanced.computeBoundingSphere();
      if (def?.float === true) {
        const update: PropFloatUpdate = createPropFloat(instanced, list.map((placement: Placement): Matrix4 => placement.matrix), object.matrixWorld);
        update(GLOW_CLOCK.value);
        floating.push(update);
      }
      if (batch.horizon?.foreground === true || (def !== undefined && isTall(def.height) && !fadeWholeProp(def.model, def.occluder))) occluders.push(instanced);
      still.hold(instanced);
    });
  };
  for (const [batch, gltf] of loaded) addBatch(batch, gltf);
  let live: boolean = true;
  const dressLate = async (): Promise<void> => {
    const batches: Batch[] = [...latePlacements.values()];
    const surfaceIds: Set<string> = new Set<string>(batches.flatMap((batch: Batch): string[] => Object.values(content.props.get(batch.prop)?.surfaces ?? {})));
    const [models]: [[Batch, LoadedModel][], void] = await Promise.all([
      Promise.all(
        batches.map(async (batch: Batch): Promise<[Batch, LoadedModel]> => [batch, await loadModel(loader, batch.model)]),
      ),
      preloadSurfaces(content, surfaceIds),
    ]);
    if (!live) return;
    await workPaced(models, ([batch, gltf]: [Batch, LoadedModel]): void => (live ? addBatch(batch, gltf) : undefined), browserPacer());
  };

  await Promise.all(
    conditionals.map(async (conditional: Conditional): Promise<void> => {
      const gltf: LoadedModel = await loadModel(loader, conditional.def.model);
      const object: Object3D = gltf.scene.clone(true);
      object.position.set(conditional.placed.x, conditional.placed.y + liftAt(zone, conditional.placed.x, conditional.placed.z), conditional.placed.z);
      object.rotation.y = conditional.placed.rotationDegrees * DEGREES;
      object.scale.setScalar(conditional.def.scale);
      object.traverse((child: Object3D): void => {
        if (!(child instanceof Mesh)) return;
        child.castShadow = true;
        child.receiveShadow = true;
        const shared: unknown = child.material;
        const own: MeshStandardMaterial[] = standardMaterials(shared).map((material: MeshStandardMaterial): MeshStandardMaterial => standardMaterials(dressedProp(content, conditional.def.surfaces, material, dressingFor(dressing, conditional.def))).map((worn: MeshStandardMaterial): MeshStandardMaterial => tintProp(carryLook(worn, worn.clone()), conditional.def.tint))[0] ?? patchZoneBounceMaterial(tintProp(material.clone(), conditional.def.tint)));
        const first: MeshStandardMaterial | undefined = own[0];
        if (Array.isArray(shared)) {
          if (own.length !== shared.length) return;
          child.material = own;
        } else if (first !== undefined) {
          child.material = first;
        } else {
          return;
        }
        for (const material of own) material.transparent = true;
        if (isTall(conditional.def.height)) {
          for (const material of own) withCutaway(material, propWidth(conditional.def));
          occluders.push(child);
        }
        conditional.materials.push(...own);
      });
      object.visible = false;
      still.hold(object);
      conditional.object = object;
    }),
  );

  const lids: LiddedProps = createLiddedProps(loader, lidded, (def: PropDef, material: MeshStandardMaterial): Material => cutFor(def, finish(def, dressedProp(content, def.surfaces, material, dressingFor(dressing, def)))));
  await lids.ready;
  group.add(lids.group);

  const roofs: TunnelRoofs = createTunnelRoofs(loader, content, zone, (def: PropDef, material: MeshStandardMaterial): MeshStandardMaterial[] => standardMaterials(dressedProp(content, def.surfaces, material, dressingFor(dressing, def))).map((worn: MeshStandardMaterial): MeshStandardMaterial => carryLook(worn, worn.clone())));
  await roofs.ready;
  group.add(roofs.group);

  const width: number = zoneColumns(zone) * zone.cellSize;
  const depth: number = zoneRows(zone) * zone.cellSize;
  const inCave: boolean = caveWallLook(zone) !== null;
  const bed = inCave ? null : backdropMaterial(content, zone);
  const plain: MeshBasicMaterial | MeshStandardMaterial = inCave ? caveDark() : new MeshStandardMaterial({ color: new Color(zone.ambience.abyss), roughness: 1, metalness: 0 });
  const abyss: Mesh = new Mesh(backdropPlane(width, depth), bed ?? plain);
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.set(width / 2, ZONE_VIEW.abyssDepth, depth / 2);
  abyss.receiveShadow = !inCave;
  abyss.renderOrder = GROUND_ORDER.abyss;
  group.add(abyss);
  const mistWall: MistWallView | null = zone.weather.mistWall === null ? null : buildMistWall(zone.weather.mistWall);
  const embers: Embers = createEmbers(zone.weather.embers);
  if (embers.points !== null) group.add(embers.points);
  const dial: FloorDialView | null = createFloorDial(content, zone);
  const air: CaveAir | null = createCaveAir(zone, quality === 'mobile');
  if (air !== null) group.add(air.points);
  const beams: LightBeams | null = createLightBeams(content, zone);
  const smoke: CampSmoke | null = createCampSmoke(smokeFires);
  for (const shown of [mistWall?.group, dial?.mesh, beams?.mesh, smoke?.mesh]) if (shown !== undefined) group.add(shown);
  const localWind: Vector2 = new Vector2();
  let effectsDensity: number = 1;
  scene.add(group);
  const dressed: Promise<void> = dressLate().catch((): void => undefined);

  const cutaway: symbol = claimCutaway(occluders, terrainSight);
  const fadeClaim: symbol = claimFade(fadeSets);
  const zoneBounce: ZoneBounce = createZoneBounce(content, zone);
  const endLandscape = commitLandscape();
  const zoneLight: ZoneLightBake = createZoneLightBake(authored ? zone.id : 'descent');
  const life: LifeView = createLifeView(LIFE, authored ? placesFor(LIFE, zone.id, 'zone') : [], lifeDensity(1, quality === 'mobile'));
  const fights: Vec2[] = [];
  group.add(life.group);
  const groundAt = (x: number, z: number): number => zone.floorHeight + liftAt(zone, x, z);
  const pool: PointLight[] = takeLightSlots(scene, group, zoneLamps());
  let activeLights: number = pool.length;
  return {
    zone,
    group,
    ready: dressed,
    setGraphics(preset: GraphicsPreset): void {
      activeLights = showLightSlots(pool, preset.lights);
      effectsDensity = preset.effectsDensity;
      verges?.setDensity(preset.effectsDensity);
      air?.setDensity(preset.effectsDensity);
      life.setDensity(lifeDensity(preset.effectsDensity, quality === 'mobile'));
    },
    withLamps: <T>(lamps: number, work: () => T): T => withLightSlots(pool, lamps, work),
    get torches(): readonly Vector3[] {
      return sources.flatMap((source: Source): Vector3[] => (source.flame !== null && (source.conditional === null || source.conditional.on === true) ? [source.flame] : []));
    },
    get flames(): readonly FlameSite[] {
      return sources.flatMap((source: Source): FlameSite[] => (source.flameSite !== null && (source.conditional === null || source.conditional.on === true || source.conditional.shown > 0) ? [source.flameSite] : []));
    },
    get lightsVersion(): number {
      return lightsVersion;
    },
    takeLifeEvents(): LifeEvent[] {
      return [...life.takeEvents(), ...lids.takeEvents(), ...(crusher?.takeEvents() ?? []), ...(forge?.takeEvents() ?? []), ...(bell?.takeEvents() ?? []), ...(mill?.takeEvents() ?? []), ...(gate?.takeEvents() ?? [])];
    },
    dispose(): void {
      live = false;
      endLandscape();
      mill?.dispose();
      crusher?.dispose();
      forge?.dispose();
      bell?.dispose();
      vaults.dispose();
      zoneBounce.dispose();
      zoneLight.dispose();
      resetCutaway(cutaway);
      resetFade(fadeClaim);
      for (const geometry of fadeGeometries) geometry.dispose();
      lids.dispose();
      roofs.dispose();
      life.dispose();
      group.removeFromParent();
      verges?.dispose();
      walls?.dispose();
      ground.dispose();
      falls.dispose();
      still.dispose();
      for (const awning of awnings) awning.flutter.dispose();
      for (const material of tintedMaterials) material.dispose();
      returnLightSlots(scene, pool);
      for (const conditional of conditionals) {
        for (const material of conditional.materials) material.dispose();
      }
      abyss.geometry.dispose();
      plain.dispose();
      mistWall?.dispose();
      embers.dispose();
      dial?.dispose();
      air?.dispose();
      beams?.dispose();
      smoke?.dispose();
    },
    update(time: number, dt: number, world: World, focus: ViewFocus): void {
      mill?.update(world.player.pos, dt);
      crusher?.update(world.player.pos, dt);
      forge?.update(world.player.pos, dt);
      bell?.update(world.player.pos, dt);
      gate?.update(world, dt);
      vaults.update(world.player.flags, dt);
      for (const lit of [zoneBounce, zoneLight]) lit.update(time);
      const burning: number = stepFires(dt);
      verges?.update(time);
      ground.update(world.time);
      tickGlow(time);
      for (const update of floating) update(GLOW_CLOCK.value);
      air?.update(time, world.player.pos.x, world.player.pos.z);
      beams?.update(time);
      embers.update(time, world.player.pos.x, groundAt(world.player.pos.x, world.player.pos.z), world.player.pos.z);
      if (smoke !== null || awnings.length > 0) {
        const wind: Readonly<Vector2> = focus.wind ?? windAt(time, localWind);
        smoke?.update(time, wind, effectsDensity);
        for (const awning of awnings) awning.flutter.update(time, wind.x * awning.windX + wind.y * awning.windZ, effectsDensity);
      }
      mistWall?.update(time, focus.flash);
      life.update(time, dt, world.player.pos, groundAt, fightsInto(world, fights));
      roofs.update(world.player.pos.x, world.player.pos.z, dt);
      if (fadeSets.length > 0) setFadeTargets(fadeTargets(world.player.pos, world.monsters, world.ground, groundAt));
      lids.update(world.service, time, dt);
      for (const conditional of conditionals) {
        const wanted: boolean = conditional.wanted(world);
        if (conditional.on === null) conditional.shown = wanted ? 1 : 0;
        if (wanted !== conditional.on) {
          conditional.on = wanted;
          lightsVersion += 1;
        }
        const target: number = wanted ? 1 : 0;
        conditional.shown += (target - conditional.shown) * (1 - Math.exp(-ZONE_VIEW.appearRate * dt));
        if (Math.abs(target - conditional.shown) < ZONE_VIEW.settledWithin) conditional.shown = target;
        for (const material of conditional.materials) material.opacity = conditional.shown;
        if (conditional.object !== null) conditional.object.visible = conditional.shown > 0;
      }
      const player = world.player.pos;
      for (const source of ranked) {
        const lit: boolean = source.conditional === null || source.conditional.shown > 0;
        source.score = lit ? Math.hypot(source.point.x - player.x, source.point.z - player.z) - source.distance : Number.POSITIVE_INFINITY;
      }
      ranked.sort((a: Source, b: Source): number => a.score - b.score);
      const cutoff: number = ranked[activeLights]?.score ?? Number.POSITIVE_INFINITY;
      pool.forEach((light: PointLight, index: number): void => {
        const source: Source | undefined = ranked[index];
        if (index >= activeLights || source === undefined || source.score === Number.POSITIVE_INFINITY) {
          light.intensity = 0;
          return;
        }
        const shown: number = source.conditional === null ? 1 : source.conditional.shown;
        light.position.copy(source.point);
        light.color.copy(source.color);
        light.distance = source.distance;
        light.decay = source.decay;
        light.intensity = source.intensity * lightShare(cutoff, source.score) * shown * burning * lightLevel(source.form, time, source.phase);
      });
    },
  };
}
