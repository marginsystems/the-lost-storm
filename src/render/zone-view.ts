import type { LoadedModel } from './loaded-model.ts';
import { buildCrusher } from './ore-crusher.ts';
import { buildForge } from './lava-forge.ts';
import { buildWindBell } from './wind-bell.ts';
import { lampFrustum, lampScore, returnLightSlots, showLightSlots, takeLightSlots, withLightSlots, zoneLamps } from './zone-light-slots.ts';
import { buildMill } from './yard-mill.ts';
import { buildGate } from './road-gates.ts';
import { buildVaults } from './seal-vaults.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { streetWalls } from './street-walls.ts';
import { mountLamps } from './lamp-haze.ts';
import { fixtureLights, ventsSteam } from './street-fixtures.ts';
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
import { cullFixedProps, cullStaticProps } from './prop-instances.ts';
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
import type { CharacterNeeds } from '../../sim/wear.ts';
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
import type { Vec2 } from '../../sim/math.ts';
import type { QualityName } from '../mobile/quality.ts';
import type { Ground } from './ground.ts';
import type { PropDressing } from './surfaces.ts';
import { carryLook, dressedProp, dressingFor, looseDressing, preloadSurfaces, propDressing, releaseSurfaces, surfaceMaterial } from './surfaces.ts';
import { GROUND_FILM } from './ground-film.ts';
import { withPatchShares } from './ground-patch.ts';
import { rainSky } from './rain-sky.ts';
import { reflectFloor } from './rain-mirror.ts';
import { sunkBy } from './ground-terrain.ts';
import { floatsOnWater } from './still-steps.ts';
import { tintProp } from './prop-tint.ts';
import { preloadNearby } from './near-preload.ts';
import type { FramePacer, TurnGate } from './paced-work.ts';
import { browserPacer, PACED_WORK, workPaced } from './paced-work.ts';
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
import { createSunBreak, type SunBreak } from './sun-break.ts';
import { createStandards, type Standards } from './standards.ts';
import type { CampSmoke } from './camp-smoke.ts';
import { createAwningFlutter, hangsInWind } from './awning-flutter.ts';
import type { AwningFlutter } from './awning-flutter.ts';
import { windAt } from './rain.ts';
import type { LiddedPlacement, LiddedProps } from './lidded-props.ts';
import { createLiddedProps } from './lidded-props.ts';
import { flamePoint, lightLevel, lightPoint } from './prop-lights.ts';
import { flameProfile, type FlameSite } from './torch-flames.ts';
import type { ZoneBounce } from './zone-bounce.ts';
import { createZoneBounce } from './zone-bounce.ts';
import type { Conditional } from './zone-conditional.ts';
import { propWidth, raiseConditional, standardMaterials } from './zone-conditional.ts';
import { stepFires } from './fires-catch.ts';
import type { ZoneLightBake } from './zone-light-bake.ts';
import { createZoneLightBake } from './zone-light-bake.ts';
import { buildShoreView } from './shore-view.ts';
import type { CommitLandscape, RaisedView, RaisePace, ViewFocus, ZoneView } from './zone-view-types.ts';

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

function compactable(batch: Batch, def: PropDef | undefined, fades: FadeSet | null): boolean {
  return def !== undefined && !def.occluder && def.float !== true && def.light === null && fades === null && batch.awning === undefined && batch.horizon === undefined;
}

function fixedProp(batch: Batch, def: PropDef | undefined): boolean {
  return def?.float !== true && def?.groundPatch !== true && batch.awning === undefined;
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

export type { RaisedView, RaisePace, ViewFocus, ZoneView } from './zone-view-types.ts';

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

export async function preloadZones(loader: GLTFLoader, content: Content, zones: readonly ZoneDef[], gate: TurnGate, live: () => boolean, needs?: CharacterNeeds): Promise<void> {
  await preloadNearby(zoneResources(content, zones, needs), {
    gate,
    live,
    model: (path: string): Promise<LoadedModel> => loadModel(loader, path, gate, undefined, 'background'),
    surface: (id: string): Promise<void> => preloadSurfaces(content, new Set([id])),
  });
}

export function releaseOtherZones(content: Content, kept: ReadonlySet<ZoneDef>, candidates: Iterable<ZoneDef> = content.zones.values()): void {
  const { models, surfaces } = zoneResources(content, kept);
  for (const surface of momentSurfaces(content)) surfaces.add(surface);
  releaseSurfaces(surfaces);
  for (const zone of candidates) {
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
  const commitLandscape: CommitLandscape = requestLandscape(zone, quality === 'mobile');
  if (zone.kind === 'void') return buildShoreView(loader, content, zone, scene, quality, commitLandscape);
  useTerrain(zone, content.props);
  const raised: RaisedView = await raiseZoneView(loader, content, zone, quality, renderer);
  return raised.stand(scene, commitLandscape);
}

export function standZoneView(raised: RaisedView, content: Content, scene: Scene, quality: QualityName): ZoneView {
  useTerrain(raised.zone, content.props);
  return raised.stand(scene, requestLandscape(raised.zone, quality === 'mobile'));
}

export async function raiseZoneView(loader: GLTFLoader, content: Content, zone: ZoneDef, quality: QualityName, renderer: WebGLRenderer | null, pace: RaisePace | null = null): Promise<RaisedView> {
  const pacer: FramePacer = pace?.pacer ?? browserPacer();
  const placements: Map<string, Batch> = new Map<string, Batch>();
  const latePlacements: Map<string, Batch> = new Map<string, Batch>();
  const group: Group = new Group();
  const still: StillCells = stillCellsIn(group);
  const sources: Source[] = [];
  const floating: PropFloatUpdate[] = [];
  const smokeFires: Vector3[] = [];
  const vents: Vector3[] = [];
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
    if (ventsSteam(look.model)) vents.push(new Vector3(x, lifted, z));
    for (const lamp of fixtureLights({ model: look.model, x, y: lifted, z, yaw, scale: look.scale })) {
      sources.push({ ...lamp, point: new Vector3(lamp.x, lamp.y, lamp.z), color: new Color(...lamp.color), flame: null, flameSite: null, form: 'glow', phase: placeHash(lamp.x, lamp.z, 1), conditional: null, score: 0 });
    }
    if (def.light === null) return;
    const source: Source = lightSource({ model: def.model, scale: def.scale * size }, def.light, zone.fires, x, lifted, z, yaw, null);
    sources.push(source);
    if (wind?.effect.form === 'smoke' && source.flame !== null) smokeFires.push(source.flame);
  };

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
  if (renderer !== null) await prepareGround(content, zone, pacer);
  const ground: Ground = buildGround(content, zone);
  const receivers: Object3D[] = [...ground.meshes];
  addStanding(still, group, ground.meshes, ground.moving);
  if (renderer !== null) {
    await ground.prepare(renderer);
    await pacer.next();
  }
  const walls: CaveWalls | null = await buildCaveWalls(content, zone, dressing, renderer === null ? null : pacer, QUALITY_TIERS[quality].shadows);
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
  const shadowsEnabled = quality === 'mobile' && renderer !== null ? (): boolean => renderer.shadowMap.enabled : null;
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
      const cuts: boolean = batch.horizon?.foreground === true || (def !== undefined && isTall(def.height) && !fadeWholeProp(def.model, def.occluder));
      if (cuts) occluders.push(instanced);
      const drawn: Object3D = still.hold(instanced);
      if (drawn === instanced && (quality === 'mobile' || zone.kind === 'town')) {
        if ((quality === 'mobile' || !cuts) && compactable(batch, def, fades)) cullStaticProps(instanced, shadowsEnabled);
        if (fixedProp(batch, def)) cullFixedProps(instanced);
      }
      if (def?.groundPatch === true && !receivers.includes(drawn)) receivers.push(drawn);
    });
  };
  const addLoaded = ([batch, gltf]: [Batch, LoadedModel]): void => addBatch(batch, gltf);
  if (pace === null) loaded.forEach(addLoaded);
  else await workPaced(loaded, addLoaded, pacer, pace.budget);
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
    await workPaced(models, ([batch, gltf]: [Batch, LoadedModel]): void => (live ? addBatch(batch, gltf) : undefined), pacer, pace?.budget ?? PACED_WORK.frameBudgetMs);
  };

  await Promise.all(conditionals.map((conditional: Conditional): Promise<void> => raiseConditional(conditional, { loader, content, zone, dressing, occluders, hold: (object: Object3D): void => void still.hold(object) })));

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
  receivers.push(abyss);
  group.add(abyss);
  const mistWall: MistWallView | null = zone.weather.mistWall === null ? null : buildMistWall(zone.weather.mistWall);
  const embers: Embers = createEmbers(zone.weather.embers);
  if (embers.points !== null) group.add(embers.points);
  const dial: FloorDialView | null = createFloorDial(content, zone);
  const air: CaveAir | null = createCaveAir(zone, quality === 'mobile');
  if (air !== null) group.add(air.points);
  const beams: LightBeams | null = createLightBeams(content, zone);
  const sun: SunBreak | null = createSunBreak(zone);
  const standards: Standards | null = createStandards(content, zone, fadeSets);
  const smoke: CampSmoke | null = createCampSmoke(smokeFires, vents);
  for (const shown of [mistWall?.group, dial?.mesh, beams?.mesh, smoke?.mesh, sun?.group, standards?.group]) if (shown !== undefined) group.add(shown);
  const localWind: Vector2 = new Vector2();
  const life: LifeView = createLifeView(LIFE, authored ? placesFor(LIFE, zone.id, 'zone') : [], lifeDensity(1, quality === 'mobile'));
  group.add(life.group);
  const clouds = rainSky(group, zone.weather.rain, zone.weather.wet);
  const ready: Promise<void> = Promise.all([dressLate(), clouds?.ready]).then((): void => undefined, (): void => undefined);
  const clear = (): void => {
    live = false;
    mill?.dispose();
    crusher?.dispose();
    forge?.dispose();
    bell?.dispose();
    vaults.dispose();
    for (const geometry of fadeGeometries) geometry.dispose();
    lids.dispose();
    roofs.dispose();
    life.dispose();
    clouds?.dispose();
    group.removeFromParent();
    verges?.dispose();
    walls?.dispose();
    ground.dispose();
    falls.dispose();
    still.dispose();
    for (const awning of awnings) awning.flutter.dispose();
    for (const material of tintedMaterials) material.dispose();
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
    sun?.dispose();
    standards?.dispose();
    smoke?.dispose();
  };
  const stand = (scene: Scene, commitLandscape: CommitLandscape): ZoneView => {
    let effectsDensity: number = 1;
    scene.add(group);
    const cutaway: symbol = claimCutaway(occluders, terrainSight);
    const fadeClaim: symbol = claimFade(fadeSets);
    const zoneBounce: ZoneBounce = createZoneBounce(content, zone);
    const stopMirror = reflectFloor(scene, { root: group, receivers, height: zone.floorHeight, rain: zone.weather.rain, clouds: clouds?.plane, cover: clouds?.cover }, zone.weather.wet);
    const endLandscape = commitLandscape();
    const zoneLight: ZoneLightBake = createZoneLightBake(authored ? zone.id : 'descent');
    const fights: Vec2[] = [];
    const groundAt = (x: number, z: number): number => zone.floorHeight + liftAt(zone, x, z);
    const pool: PointLight[] = takeLightSlots(scene, group, zoneLamps());
    const unmountLamps = mountLamps(scene, pool);
    let activeLights: number = pool.length;
    return {
      zone,
      group,
      ready,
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
      wayLight: (): null => null,
      dispose(): void {
        endLandscape();
        zoneBounce.dispose();
        stopMirror();
        zoneLight.dispose();
        resetCutaway(cutaway);
        resetFade(fadeClaim);
        unmountLamps();
        returnLightSlots(scene, pool);
        clear();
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
        sun?.update(time, effectsDensity);
        embers.update(time, world.player.pos.x, groundAt(world.player.pos.x, world.player.pos.z), world.player.pos.z);
        if (smoke !== null || standards !== null || awnings.length > 0) {
          const wind: Readonly<Vector2> = focus.wind ?? windAt(time, localWind);
          standards?.update(time, wind, effectsDensity);
          smoke?.update(time, wind, effectsDensity);
          for (const awning of awnings) awning.flutter.update(time, wind.x * awning.windX + wind.y * awning.windZ, effectsDensity);
        }
        mistWall?.update(time, focus.flash);
        life.update(time, dt, world.player.pos, groundAt, fightsInto(world, fights));
        roofs.update(world.player.pos.x, world.player.pos.z, dt);
        if (fadeSets.length > 0) setFadeTargets(fadeTargets(world.player.pos, world.monsters, world.ground, groundAt, world.npcs));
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
        const frustum = lampFrustum(scene);
        for (const source of ranked) {
          const lit: boolean = source.conditional === null || source.conditional.shown > 0;
          source.score = lit ? lampScore(frustum, source.point, source.distance, player.x, player.z) : Number.POSITIVE_INFINITY;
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
  };
  return { zone, group, ready, stand, drop: clear };
}
