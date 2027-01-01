import type { LoadedModel } from './loaded-model.ts';
import { returnLightSlots, takeLightSlots } from './zone-light-slots.ts';
import type { Material, Object3D, Scene } from 'three';
import { Box3, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { MarkerKind } from '../../sim/content/marker-types.ts';
import type { Place, PlaceRef } from '../../sim/content/markers.ts';
import { markerDressing, markerKind, samePlace, wayHomePlace, zonePlaces } from '../../sim/content/markers.ts';
import type { Content, PackMember, ZoneDef, ZoneExit, ZonePack } from '../../sim/content/types.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { exitAllowed, exitShown } from '../../sim/world/exits.ts';
import { bossWayOpensIn, isWayHome, portalEndHere } from '../../sim/world/portal.ts';
import type { PortalEnd } from '../../sim/world/portal-types.ts';
import { findExit } from '../../sim/world/zones.ts';
import type { World } from '../../sim/world/types.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { renderBudget } from '../mobile/quality.ts';
import { loadModel } from './character-loader.ts';
import { CONTACT_SHADOW, contactShadow } from './contact-shadow.ts';
import type { PickColumn, PickRay } from './marker-pick.ts';
import { nearestColumn } from './marker-pick.ts';
import type { ClimbUniforms, WakePiece, WakePose, WakeState } from './marker-awaken.ts';
import { advanceWake, climbHeight, climbingGlow, landedBetween, MARKER_AWAKEN, posePiece, pulseFlare, startWake, wakePieces, wakePose, wakeShare } from './marker-awaken.ts';
import type { PlaceVeil } from './place-veil.ts';
import { CARVED_GLOW, layCarving } from './place-carving.ts';
import { SOCKETED_CRYSTAL } from './waypoint-crystal.ts';
import { createPlaceVeil, fitVeil } from './place-veil.ts';
import { skipRainMirror } from './rain-mirror.ts';
import { propDressing, dressedProp } from './surfaces.ts';
import { floorUp } from './terrain-lift.ts';

export const PLACE_MARKERS = {
  glyphBase: 0x26282c,
  glyphRoughness: 0.85,
  crystalBase: 0x262c33,
  crystalRoughness: 0.26,
  crystalMetalness: 0.12,
  glow: 1.3,
  usedFor: 0.75,
  showDepth: 3.4,
  gone: 0.01,
  shown: 0.5,
  lightDecay: 1.8,
  lightSlots: 4,
  lightFadeBand: 7,
  bobRate: 1.7,
  stoneFallback: 0x8a8580,
  wayRetry: 4,
  wayTries: 3,
} as const;

interface FailedWay {
  wait: number;
  tries: number;
}

interface MarkerParts {
  readonly glows: readonly MeshStandardMaterial[];
  readonly focal: Object3D | null;
  readonly focalRest: number;
  readonly seal: Object3D | null;
  readonly sealRest: number;
  readonly veil: PlaceVeil | null;
  readonly pieces: readonly WakePiece[];
  readonly climb: ClimbUniforms;
  readonly top: number;
}

export interface MarkerView {
  readonly place: Place;
  readonly root: Group;
  readonly ground: number;
  readonly light: PointLight;
  readonly level: Spring;
  readonly rise: Spring;
  readonly shut: Spring;
  readonly shown: Spring;
  parts: MarkerParts | null;
  usedLeft: number;
  spin: number;
  wake: WakeState;
}

export interface PlaceState {
  readonly shown: boolean;
  readonly open: boolean;
  readonly awake: boolean;
  readonly busy: boolean;
}

export interface PlaceMarkers {
  readonly ready: Promise<void>;
  update(dt: number, time: number, world: World): number;
  aim(ref: PlaceRef | null): void;
  use(ref: PlaceRef): void;
  pick(ray: PickRay): PlaceRef | null;
  dispose(): void;
}

function wayHome(world: World): PortalEnd | null {
  const end: PortalEnd | null = portalEndHere(world);
  return isWayHome(end) ? end : null;
}

export function wayHomeModel(content: Content, zone: ZoneDef): string | null {
  if (!bossWayOpensIn(zone)) return null;
  const eligible: boolean = floorOf(zone) !== undefined || zone.packs.some((pack: ZonePack): boolean =>
    pack.members.some((member: PackMember): boolean => content.monsters.get(member.monster)?.boss?.opensHideout === true),
  );
  return eligible ? markerKind(content, 'home', null)?.model ?? null : null;
}

function exitOf(world: World, ref: PlaceRef): ZoneExit | null {
  return ref.type === 'exit' ? findExit(world.zone, ref.exit) : null;
}

export function placeState(world: World, ref: PlaceRef): PlaceState {
  switch (ref.type) {
    case 'waypoint':
      return { shown: true, open: true, awake: world.player.waypoints.includes(world.zone.id), busy: false };
    case 'checkpoint':
      return { shown: true, open: true, awake: world.player.respawn.type === 'checkpoint' && world.player.respawn.checkpoint === ref.checkpoint, busy: false };
    case 'portal': {
      const shown: boolean = wayHome(world) !== null;
      return { shown, open: shown, awake: shown, busy: shown && world.player.intent.type === 'portal' };
    }
    case 'exit': {
      const exit: ZoneExit | null = exitOf(world, ref);
      if (exit === null) return { shown: false, open: false, awake: false, busy: false };
      const open: boolean = exitAllowed(world, exit);
      const intent = world.player.intent;
      return { shown: exitShown(world, exit), open, awake: open, busy: intent.type === 'travel' && intent.exit === exit.id };
    }
  }
  return { shown: false, open: false, awake: false, busy: false };
}

export function viewState(world: World, place: Place): PlaceState {
  const state: PlaceState = placeState(world, place.ref);
  if (place.ref.type !== 'portal') return state;
  const end: PortalEnd | null = wayHome(world);
  return end !== null && end.pos.x === place.x && end.pos.z === place.z ? state : { shown: false, open: false, awake: false, busy: false };
}

export function levelTarget(kind: MarkerKind, state: PlaceState, aimed: boolean, used: boolean): number {
  if (used || state.busy) return kind.levels.used;
  const rest: number = state.awake ? kind.levels.awake : kind.levels.dormant;
  return aimed ? rest + kind.levels.aimed - kind.levels.awake : rest;
}

export function settledMarkers(markers: Pick<PlaceMarkers, 'ready'>, warn: (message: string) => void): Promise<void> {
  return markers.ready.catch((error: unknown): void => warn(`Loading the place markers failed: ${String(error)}`));
}

function spring(value: number): Spring {
  return { value, velocity: 0, target: value };
}

function stoneColour(content: Content, kind: MarkerKind, zone: ZoneDef): Color {
  const surface: string | undefined = markerDressing(kind, zone)['stone'];
  const tint: string | undefined = surface === undefined ? undefined : content.surfaces.get(surface)?.tint;
  return new Color(tint ?? PLACE_MARKERS.stoneFallback);
}

function glowMaterial(name: string, colour: Color, climb: ClimbUniforms): MeshStandardMaterial {
  const crystal: boolean = name === 'crystal';
  const material: MeshStandardMaterial = new MeshStandardMaterial({ color: crystal ? PLACE_MARKERS.crystalBase : PLACE_MARKERS.glyphBase, roughness: crystal ? PLACE_MARKERS.crystalRoughness : PLACE_MARKERS.glyphRoughness, metalness: crystal ? PLACE_MARKERS.crystalMetalness : 0, emissive: colour, emissiveIntensity: 0, flatShading: crystal });
  material.name = name;
  climbingGlow(material, climb, crystal ? SOCKETED_CRYSTAL : CARVED_GLOW);
  return material;
}

function veilBox(node: Object3D): Box3 {
  const box: Box3 = new Box3();
  node.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh) || !(child.geometry instanceof BufferGeometry)) return;
    child.geometry.computeBoundingBox();
    if (child.geometry.boundingBox !== null) box.union(child.geometry.boundingBox);
  });
  return box;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function modelTop(scene: Object3D): number {
  const box: Box3 = new Box3();
  scene.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh) || !(child.geometry instanceof BufferGeometry)) return;
    child.geometry.computeBoundingBox();
    if (child.geometry.boundingBox !== null) box.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld));
  });
  return box.isEmpty() ? 0 : box.max.y;
}

function dressModel(model: LoadedModel, content: Content, zone: ZoneDef, kind: MarkerKind, root: Group): MarkerParts {
  const scene: Object3D = model.scene.clone(true);
  const colour: Color = new Color(kind.color);
  const glows: MeshStandardMaterial[] = [];
  const carved: Object3D[] = [];
  const climb: ClimbUniforms = { uClimb: { value: MARKER_AWAKEN.climbOpen }, uClimbFeather: { value: MARKER_AWAKEN.climbFeather } };
  const dress: Readonly<Record<string, string>> = markerDressing(kind, zone);
  const veilNode: Object3D | null = kind.veil === null ? null : (scene.getObjectByName(kind.veil.node) ?? null);
  const veil: PlaceVeil | null = kind.veil === null || veilNode === null ? null : createPlaceVeil(kind.veil, veilBox(veilNode), stoneColour(content, kind, zone));
  const veiled: Set<Object3D> = new Set<Object3D>();
  if (veil !== null && veilNode !== null) {
    veilNode.traverse((child: Object3D): void => {
      if (!(child instanceof Mesh)) return;
      const geometry: unknown = child.geometry;
      if (kind.veil?.shape === 'arch' && isGeometry(geometry)) fitVeil(geometry);
      child.material = veil.material;
      child.castShadow = false;
      child.receiveShadow = false;
      veiled.add(child);
    });
  }
  scene.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh) || veiled.has(child)) return;
    const source: unknown = child.material;
    if (!(source instanceof MeshStandardMaterial)) return;
    if (kind.glow.includes(source.name)) {
      const glow: MeshStandardMaterial = glowMaterial(source.name, colour, climb);
      glows.push(glow);
      if (source.name !== 'crystal') carved.push(child);
      child.material = glow;
      child.castShadow = true;
      return;
    }
    const worn: Material = dressedProp(content, dress, source, propDressing(zone));
    child.material = worn;
    child.castShadow = true;
    child.receiveShadow = true;
  });
  root.add(scene);
  root.updateMatrixWorld(true);
  for (const mesh of carved) {
    if (!(mesh instanceof Mesh)) continue;
    const geometry: unknown = mesh.geometry;
    if (isGeometry(geometry)) layCarving(geometry, mesh.getWorldScale(new Vector3()).x);
  }
  const top: number = modelTop(scene) - root.position.y;
  const focal: Object3D | null = kind.focal === null ? null : (scene.getObjectByName(kind.focal.node) ?? null);
  const seal: Object3D | null = kind.seal === null ? null : (scene.getObjectByName(kind.seal.node) ?? null);
  return { glows, focal, focalRest: focal?.position.y ?? 0, seal, sealRest: seal?.position.y ?? 0, veil, pieces: wakePieces(scene, kind.awaken?.pieces ?? []), climb, top: Math.max(0, top) };
}

function viewPose(view: MarkerView): WakePose {
  return wakePose(wakeShare(view.wake), view.place.kind.awaken?.pieces.length ?? 0);
}

function poseParts(view: MarkerView, parts: MarkerParts, dt: number, time: number, pose: WakePose): void {
  const kind: MarkerKind = view.place.kind;
  const level: number = Math.max(0, view.level.value);
  for (const glow of parts.glows) glow.emissiveIntensity = level * PLACE_MARKERS.glow;
  for (const piece of parts.pieces) posePiece(piece, pose.pieces[piece.index] ?? 1);
  parts.climb.uClimb.value = climbHeight(view.root.position.y, parts.top, pose.climb, view.wake.type === 'awake');
  if (parts.focal !== null && kind.focal !== null) {
    const rise: number = Math.min(1, Math.max(0, view.rise.value));
    view.spin += dt * kind.focal.spin * rise * Math.max(1, level);
    parts.focal.rotation.y = view.spin;
    parts.focal.position.y = parts.focalRest + kind.focal.lift * view.rise.value + kind.focal.bob * rise * Math.sin(time * PLACE_MARKERS.bobRate + view.root.position.x);
    const grown: number = kind.awaken === null ? 1 : Math.max(MARKER_AWAKEN.crystalFloor, pose.crystal);
    parts.focal.scale.setScalar(grown);
    parts.focal.visible = grown > PLACE_MARKERS.gone;
  }
  if (parts.seal !== null && kind.seal !== null) {
    const shut: number = Math.min(1, Math.max(0, view.shut.value));
    parts.seal.position.y = parts.sealRest - kind.seal.sink * (1 - view.shut.value);
    parts.seal.visible = shut > PLACE_MARKERS.gone;
  }
  if (parts.veil !== null) {
    parts.veil.uniforms.uStrength.value = level * Math.max(0, 1 - view.shut.value);
    parts.veil.uniforms.uTime.value = time;
  }
}

export function placeGlow(kind: Pick<MarkerKind, 'light'>, level: number, shut: number): number {
  return kind.light.intensity * level * (1 - Math.min(1, Math.max(0, shut)));
}

export function placeView(place: Place, state: PlaceState, group: Group): MarkerView {
  const root: Group = new Group();
  const ground: number = floorUp(place.x, 0, place.z);
  root.position.set(place.x, ground, place.z);
  root.rotation.y = place.yaw;
  if (place.kind.shadow > 0) {
    const shadow: Mesh = contactShadow();
    shadow.scale.setScalar(place.kind.shadow / CONTACT_SHADOW.radius);
    skipRainMirror(shadow);
    root.add(shadow);
  }
  const light: PointLight = new PointLight(new Color(place.kind.color), 0, place.kind.light.distance, PLACE_MARKERS.lightDecay);
  light.position.set(place.x + Math.sin(place.yaw) * place.kind.light.forward, ground + place.kind.light.height, place.z + Math.cos(place.yaw) * place.kind.light.forward);
  group.add(root);
  const level: number = levelTarget(place.kind, state, false, false);
  return { place, root, ground, light, level: spring(level), rise: spring(state.awake ? 1 : 0), shut: spring(state.open ? 0 : 1), shown: spring(state.shown ? 1 : 0), parts: null, usedLeft: 0, spin: place.x * 0.37 + place.z * 0.61, wake: startWake(place.kind.awaken === null || state.awake) };
}

export function placeLightSlots(scene: Scene, group: Group, lights: boolean): PointLight[] {
  return takeLightSlots(scene, group, lights ? PLACE_MARKERS.lightSlots : 0, PLACE_MARKERS.lightDecay);
}

interface ScoredPlace {
  readonly light: PointLight;
  readonly score: number;
}

function scorePlace(view: MarkerView, x: number, z: number): ScoredPlace {
  const light: PointLight = view.light;
  const score: number = light.intensity > 0 ? Math.hypot(light.position.x - x, light.position.z - z) - light.distance : Number.POSITIVE_INFINITY;
  return { light, score };
}

function byScore(a: ScoredPlace, b: ScoredPlace): number {
  if (a.score === b.score) return 0;
  return a.score < b.score ? -1 : 1;
}

export function lightPlaces(slots: readonly PointLight[], views: readonly MarkerView[], x: number, z: number): void {
  const ranked: ScoredPlace[] = views.map((view: MarkerView): ScoredPlace => scorePlace(view, x, z)).toSorted(byScore);
  const cutoff: number = ranked[slots.length]?.score ?? Number.POSITIVE_INFINITY;
  slots.forEach((slot: PointLight, index: number): void => {
    const place: ScoredPlace | undefined = ranked[index];
    if (place === undefined || place.score === Number.POSITIVE_INFINITY) {
      slot.intensity = 0;
      return;
    }
    const fade: number = cutoff === Number.POSITIVE_INFINITY ? 1 : Math.min(1, Math.max(0, (cutoff - place.score) / PLACE_MARKERS.lightFadeBand));
    slot.position.copy(place.light.position);
    slot.color.copy(place.light.color);
    slot.distance = place.light.distance;
    slot.decay = place.light.decay;
    slot.intensity = place.light.intensity * fade;
  });
}

export function showPlace(view: MarkerView, shown: number): void {
  view.root.visible = Math.min(1, Math.max(0, shown)) > PLACE_MARKERS.gone;
  view.root.position.y = view.ground - PLACE_MARKERS.showDepth * (1 - shown);
  view.light.position.y = view.root.position.y + view.place.kind.light.height;
}

export function createPlaceMarkers(scene: Scene, loader: GLTFLoader, content: Content, zone: ZoneDef, world: World): PlaceMarkers {
  const group: Group = new Group();
  const slots: PointLight[] = placeLightSlots(scene, group, renderBudget().markerLights);
  let aimed: PlaceRef | null = null;
  const views: MarkerView[] = zonePlaces(content, zone).map((place: Place): MarkerView => placeView(place, placeState(world, place.ref), group));
  scene.add(group);
  let disposed: boolean = false;
  const dropView = (view: MarkerView): void => {
    view.root.removeFromParent();
    view.light.dispose();
    for (const glow of view.parts?.glows ?? []) glow.dispose();
    view.parts?.veil?.material.dispose();
  };
  const dress = async (view: MarkerView): Promise<void> => {
    const model: LoadedModel = await loadModel(loader, view.place.kind.model);
    if (disposed || !views.includes(view)) return;
    view.parts = dressModel(model, content, zone, view.place.kind, view.root);
    poseParts(view, view.parts, 0, 0, viewPose(view));
  };
  const ready: Promise<void> = Promise.all(views.map(dress)).then((): void => undefined);
  const early: string | null = wayHomeModel(content, zone);
  if (early !== null) loadModel(loader, early).catch((): void => undefined);
  const unloaded: Map<string, FailedWay> = new Map<string, FailedWay>();
  const waitingOut = (key: string, dt: number): boolean => {
    const failed: FailedWay | undefined = unloaded.get(key);
    if (failed === undefined) return false;
    failed.wait -= dt;
    return failed.wait > 0 || failed.tries >= PLACE_MARKERS.wayTries;
  };
  const raiseWay = (current: World, dt: number): void => {
    const end: PortalEnd | null = current.zone === zone ? wayHome(current) : null;
    if (end === null || waitingOut(`${end.pos.x},${end.pos.z}`, dt) || views.some((view: MarkerView): boolean => view.place.ref.type === 'portal' && view.place.x === end.pos.x && view.place.z === end.pos.z)) return;
    const place: Place | null = wayHomePlace(content, end.pos);
    if (place === null) return;
    const view: MarkerView = placeView(place, { shown: false, open: false, awake: false, busy: false }, group);
    showPlace(view, 0);
    views.push(view);
    void dress(view).catch((): void => {
      const key: string = `${place.x},${place.z}`;
      unloaded.set(key, { wait: PLACE_MARKERS.wayRetry, tries: (unloaded.get(key)?.tries ?? 0) + 1 });
      const index: number = views.indexOf(view);
      if (index >= 0) views.splice(index, 1);
      dropView(view);
    });
  };
  const sinkWays = (): void => {
    for (let index: number = views.length - 1; index >= 0; index -= 1) {
      const view: MarkerView | undefined = views[index];
      if (view === undefined || view.place.ref.type !== 'portal' || view.shown.target > 0 || view.shown.value > PLACE_MARKERS.gone || view.shown.velocity > 0) continue;
      dropView(view);
      views.splice(index, 1);
    }
  };

  return {
    ready,
    update(dt: number, time: number, current: World): number {
      let kick: number = 0;
      raiseWay(current, dt);
      for (const view of views) {
        const state: PlaceState = viewState(current, view.place);
        const kind: MarkerKind = view.place.kind;
        const pieces: number = kind.awaken?.pieces.length ?? 0;
        const before: WakeState = view.wake;
        if (kind.awaken !== null) view.wake = advanceWake(view.wake, state.awake, dt);
        if (landedBetween(wakeShare(before), wakeShare(view.wake), pieces)) kick += MARKER_AWAKEN.kick;
        if (before.type === 'waking' && view.wake.type === 'awake') view.usedLeft = PLACE_MARKERS.usedFor;
        const pose: WakePose = viewPose(view);
        view.usedLeft = Math.max(0, view.usedLeft - dt);
        const waking: boolean = view.wake.type === 'waking';
        springTo(view.level, waking ? kind.levels.dormant + (kind.levels.awake - kind.levels.dormant) * pose.glow : levelTarget(kind, state, samePlace(aimed, view.place.ref), view.usedLeft > 0));
        springTo(view.rise, kind.awaken === null ? (state.awake ? 1 : 0) : pose.crystal);
        springTo(view.shut, state.open ? 0 : 1);
        springTo(view.shown, state.shown ? 1 : 0);
        stepSpring(view.level, dt);
        stepSpring(view.rise, dt);
        stepSpring(view.shut, dt);
        stepSpring(view.shown, dt);
        const shown: number = Math.min(1, Math.max(0, view.shown.value));
        showPlace(view, view.shown.value);
        const level: number = Math.max(0, view.level.value);
        const lit: number = kind.awaken === null ? level : (view.wake.type === 'asleep' ? 0 : level) + kind.levels.awake * MARKER_AWAKEN.pulseLight * pulseFlare(pose.pulse);
        view.light.intensity = placeGlow(kind, lit, view.shut.value) * shown;
        if (view.parts !== null) poseParts(view, view.parts, dt, time, pose);
      }
      sinkWays();
      lightPlaces(slots, views, current.player.pos.x, current.player.pos.z);
      return kick;
    },
    aim(ref: PlaceRef | null): void {
      aimed = ref;
    },
    use(ref: PlaceRef): void {
      for (const view of views) if (samePlace(view.place.ref, ref)) view.usedLeft = PLACE_MARKERS.usedFor;
    },
    pick(ray: PickRay): PlaceRef | null {
      const columns: (readonly [PlaceRef, PickColumn])[] = [];
      for (const view of views) {
        if (view.place.ref.type === 'checkpoint' || view.shown.value < PLACE_MARKERS.shown) continue;
        columns.push([view.place.ref, { x: view.place.x, y: view.ground, z: view.place.z, radius: view.place.kind.pick.radius, height: view.place.kind.pick.height }]);
      }
      return nearestColumn(ray, columns);
    },
    dispose(): void {
      disposed = true;
      group.removeFromParent();
      returnLightSlots(scene, slots);
      for (const view of views) dropView(view);
    },
  };
}
