import type { AnimationClip, Group, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { AdditiveBlending, Color, DataTexture, Fog, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, HeroDef, SurfaceDef } from '../../sim/content/types.ts';
import type { HeroAppearance } from '../../sim/appearance.ts';
import { plainHero } from '../../sim/appearance.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { Look } from '../../sim/wear.ts';
import { heroBase, lookOf } from '../../sim/wear.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { hasWear, instantiateRig, RIM_LIGHT, updateRigAnimation } from '../render/character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from '../render/character-loader.ts';
import { contactShadow } from '../render/contact-shadow.ts';
import { surfaceMaterial } from '../render/surfaces.ts';
import type { QualityName } from '../mobile/quality.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { createLobbyEmotes, LOBBY_CLIPS } from './lobby-emotes.ts';
import { createGestureClips, fetchGestureClip } from '../render/gesture-clips.ts';
import { turnGate, type FramePacer } from '../render/paced-work.ts';
import { createLobbyPipeline } from './lobby-render.ts';
import type { LobbyPipeline } from './lobby-render.ts';
import { groundGeometry, valueNoise } from './lobby-ground.ts';
import { createSetDressing } from './lobby-scenery.ts';
import type { SkirtGround } from './lobby-skirt.ts';
import type { SetDressing } from './lobby-scenery.ts';
import { LOBBY_SETS, pickSet, setMounds } from './lobby-sets.ts';
import type { LobbySet } from './lobby-sets.ts';
import type { Mound } from './lobby-ground.ts';
import { createLobbyShaft } from './lobby-shaft.ts';
import { groundContact, LOBBY_CONTACT, softenOnGround } from './lobby-contact.ts';
import type { GroundContact } from './lobby-contact.ts';
import type { LobbyShaft } from './lobby-shaft.ts';
import { createLobbyLights } from './lobby-lights.ts';
import type { LobbyLights } from './lobby-lights.ts';
import { createLobbyMist } from './lobby-mist.ts';
import { bodyRoles, createLobbyLife } from './lobby-life.ts';
import type { BodyRoles, LobbyLife } from './lobby-life.ts';
import type { LobbyMist } from './lobby-mist.ts';
import { arrivingFraming, createLobbyArrival } from './lobby-arrival.ts';
import type { LobbyArrival } from './lobby-arrival.ts';
import { createLobbyOrbit, grab, LOBBY_ORBIT, lobbyWheel, orbitBy, release, steered, stepOrbit, stepSpring, zoomBy } from './lobby-orbit.ts';
import type { LobbyOrbit, LobbyWheel, OrbitView, Spring } from './lobby-orbit.ts';
import { createHeroGate, holdFor } from './hero-hold.ts';
import type { HeroGate } from './hero-hold.ts';
import { createHeroAhead } from './hero-ahead.ts';
import type { AheadBody, HeroAhead } from './hero-ahead.ts';
import { createHeroPrep } from './hero-prep.ts';
import type { HeroLooks, HeroPrep } from './hero-prep.ts';
import { within } from '../bounded-wait.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { placedWithin, unwarm, WARM_UP } from '../render/warm-up.ts';
import { footing, lowestOf } from './foot-plant.ts';
import type { Footing } from './foot-plant.ts';
import { REDUCED_MOTION } from '../render/effect-kit.ts';

export const LOBBY_STAGE = {
  background: 0x05070b,
  fov: 18,
  cameraHeight: 1.4,
  cameraDistance: 10.2,
  lookHeight: 0.98,
  near: 0.1,
  far: 96,
  facing: -0.34,
  rimGlow: 0x000000,
  groundWet: 0.12,
  groundShade: 0.6,
  groundRelief: 0.85,
  groundRadius: 14,
  groundSegments: 72,
  groundEdge: 0.06,
  mistDepths: [2.4, 0.9, -1.2, -2.6, -4.2, -6.2, -8.6, -11],
  mistWidth: 16,
  mistHeight: 2.2,
  mistLift: 0.32,
  mistColor: 0x8394b0,
  mistOpacity: 0.11,
  mistNearOpacity: 0.05,
  mistDrift: 0.1,
  mistTextureWide: 128,
  mistTextureTall: 48,
  mistWisps: 5.5,
  mistWispRise: 2.2,
  rootId: 'lobby',
  zoomProperty: '--lobby-zoom',
  footSamples: 16,
  soleClearance: 0.002,
  swapSpring: { freq: 1.8, damping: 1 },
  presenceSpring: { freq: 1.6, damping: 1 },
  presenceGone: 0.01,
  warmFade: 0.5,
  swapAt: 0.985,
  swapClear: 0.004,
  coverColor: 0x070a10,
  coverWide: 2.8,
  coverTall: 4.1,
  coverAhead: 1.2,
  coverHeight: 1.05,
  coverPlateau: 0.6,
  coverTextureSize: 64,
  coverOrder: 20,
} as const;

export const LOBBY_ORBIT_UI: string = '.lobby-column, .lobby-side, .lobby-sheet, .lobby-ladder, .lobby-dock, #title, button, a, input, select, textarea, [role="dialog"]:not(#lobby)';

export const LOBBY_FRAMING = {
  wide: { across: 0.66, down: -0.01, zoom: 1.2 },
  tall: { across: 0.5, down: 0.222, zoom: 0.62 },
  tallBelow: 0.8,
} as const;

export interface Framing {
  readonly across: number;
  readonly down: number;
  readonly zoom: number;
}

export function lobbyFraming(width: number, height: number): Framing {
  if (width <= 0 || height <= 0) return LOBBY_FRAMING.wide;
  return width / height >= LOBBY_FRAMING.tallBelow ? LOBBY_FRAMING.wide : LOBBY_FRAMING.tall;
}

export interface LobbyLook {
  readonly equipped: Equipment;
  readonly rig: string;
  readonly appearance?: HeroAppearance;
}

export function coverShare(radius: number, plateau: number): number {
  const fall: number = Math.min(1, Math.max(0, (1 - radius) / (1 - plateau)));
  return fall * fall * (3 - 2 * fall);
}

export interface LobbyStage {
  dress(look: LobbyLook): void;
  render(renderer: WebGLRenderer, dt: number, tier: QualityName, devicePixelRatio: number): boolean;
  readonly arrival: LobbyArrival;
  warm(renderer: WebGLRenderer, tier: QualityName): Promise<void>;
  warmOthers(renderer: WebGLRenderer, tier: QualityName, looks: readonly LobbyLook[]): Promise<void>;
  warmAhead(renderer: WebGLRenderer, tier: QualityName, look: LobbyLook): Promise<void>;
  steered(): boolean;
  preparing(): boolean;
  release(): void;
}

function coverTexture(): DataTexture {
  const size: number = LOBBY_STAGE.coverTextureSize;
  const data: Uint8Array = new Uint8Array(size * size * 4);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const value: number = Math.round(coverShare(Math.hypot(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1), LOBBY_STAGE.coverPlateau) * 255);
      data.fill(value, (y * size + x) * 4, (y * size + x) * 4 + 3);
      data[(y * size + x) * 4 + 3] = 255;
    }
  }
  const texture: DataTexture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function coverMesh(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const material: MeshBasicMaterial = new MeshBasicMaterial({ color: LOBBY_STAGE.coverColor, alphaMap: coverTexture(), transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false });
  const mesh: Mesh<PlaneGeometry, MeshBasicMaterial> = new Mesh(new PlaneGeometry(LOBBY_STAGE.coverWide, LOBBY_STAGE.coverTall), material);
  mesh.renderOrder = LOBBY_STAGE.coverOrder;
  mesh.visible = false;
  return mesh;
}

export function mistShare(across: number, up: number, wisp: number): number {
  const side: number = Math.max(0, 1 - Math.abs(across * 2 - 1) ** 2.4);
  const low: number = Math.max(0, 1 - up) ** 1.6 * Math.min(1, up * 9);
  const body: number = Math.min(1, Math.max(0, (wisp - 0.32) / 0.5));
  return side * low * body * body * (3 - 2 * body);
}

function mistTexture(): DataTexture {
  const wide: number = LOBBY_STAGE.mistTextureWide;
  const tall: number = LOBBY_STAGE.mistTextureTall;
  const data: Uint8Array = new Uint8Array(wide * tall * 4);
  for (let y: number = 0; y < tall; y += 1) {
    for (let x: number = 0; x < wide; x += 1) {
      const across: number = (x + 0.5) / wide;
      const up: number = (y + 0.5) / tall;
      const wisp: number = 0.6 * valueNoise(across * LOBBY_STAGE.mistWisps, up * LOBBY_STAGE.mistWispRise) + 0.4 * valueNoise(across * LOBBY_STAGE.mistWisps * 2.3 + 9, up * LOBBY_STAGE.mistWispRise * 2.1 + 4);
      const value: number = Math.round(mistShare(across, up, wisp) * 255);
      const at: number = (y * wide + x) * 4;
      data.fill(value, at, at + 3);
      data[at + 3] = 255;
    }
  }
  const texture: DataTexture = new DataTexture(data, wide, tall, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function castShadows(root: Object3D): void {
  root.traverse((node: Object3D): void => {
    if (node instanceof Mesh && node.material instanceof MeshBasicMaterial) return;
    node.castShadow = true;
  });
}

function quietGround(shared: MeshStandardMaterial): MeshStandardMaterial {
  const material: MeshStandardMaterial = shared.clone();
  material.color.multiplyScalar(LOBBY_STAGE.groundShade);
  material.normalScale.multiplyScalar(LOBBY_STAGE.groundRelief);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    shared.onBeforeCompile(shader, renderer);
  };
  material.customProgramCacheKey = (): string => shared.customProgramCacheKey();
  return material;
}

function groundMaterial(def: SurfaceDef | undefined): MeshBasicMaterial | MeshStandardMaterial {
  return def === undefined ? new MeshBasicMaterial({ color: LOBBY_STAGE.background, vertexColors: true }) : quietGround(surfaceMaterial(def, 'ground', LOBBY_STAGE.groundWet));
}

function groundMesh(material: MeshBasicMaterial | MeshStandardMaterial, mounds: readonly Mound[]): Mesh {
  const mesh: Mesh = new Mesh(groundGeometry(mounds), material);
  mesh.receiveShadow = true;
  return mesh;
}

function skirtGround(material: MeshBasicMaterial | MeshStandardMaterial, def: SurfaceDef | undefined): SkirtGround | null {
  if (!(material instanceof MeshStandardMaterial) || def === undefined) return null;
  return { map: material.map, color: material.color, metres: def.metres };
}

export function floorLift(lows: readonly number[], clearance: number): number {
  if (lows.length === 0) return 0;
  return clearance - Math.min(...lows);
}

export type IdleSource = Pick<RigInstance, 'clips' | 'armed' | 'stance'>;

export function lobbyIdle(rig: IdleSource, weaponEquipped: boolean): AnimationClip {
  if (!weaponEquipped) return rig.clips.unarmed?.idle ?? rig.clips.idle;
  return rig.armed() ? (rig.stance()?.idle ?? rig.clips.idle) : rig.clips.idle;
}

function fromStage(event: Event): boolean {
  return !(event.target instanceof Element && event.target.closest(LOBBY_ORBIT_UI) !== null);
}

function take(event: Event): void {
  event.stopImmediatePropagation();
}

export function createLobbyStage(content: Content, library: CharacterLibrary, loader: GLTFLoader, pacer: FramePacer, random: () => number = Math.random): LobbyStage {
  const motion: MediaQueryList = window.matchMedia(REDUCED_MOTION);
  const set: LobbySet = pickSet(LOBBY_SETS, window.location.search);
  const mounds: readonly Mound[] = setMounds(set);
  const scene: Scene = new Scene();
  scene.fog = new Fog(LOBBY_STAGE.background, set.fogNear, set.fogFar);
  const sky: LobbyMist = createLobbyMist();
  sky.haze(set.haze);
  const camera: PerspectiveCamera = new PerspectiveCamera(LOBBY_STAGE.fov, 1, LOBBY_STAGE.near, LOBBY_STAGE.far);
  camera.position.set(0, LOBBY_STAGE.cameraHeight, LOBBY_STAGE.cameraDistance);
  camera.lookAt(0, LOBBY_STAGE.lookHeight, 0);

  const lights: LobbyLights = createLobbyLights(scene);
  const contact: GroundContact = groundContact(mounds);
  const shaft: LobbyShaft = createLobbyShaft(contact);
  scene.add(shaft.mesh);

  const groundDef: SurfaceDef | undefined = content.surfaces.get(set.ground);
  const floor: MeshBasicMaterial | MeshStandardMaterial = groundMaterial(groundDef);
  scene.add(groundMesh(floor, mounds));

  const mistAlpha: DataTexture = mistTexture();
  const mists: Mesh<PlaneGeometry, MeshBasicMaterial>[] = LOBBY_STAGE.mistDepths.map((depth: number, layer: number): Mesh<PlaneGeometry, MeshBasicMaterial> => {
    const material: MeshBasicMaterial = new MeshBasicMaterial({ color: LOBBY_STAGE.mistColor, alphaMap: mistAlpha, transparent: true, opacity: depth > 0 ? LOBBY_STAGE.mistNearOpacity : LOBBY_STAGE.mistOpacity, depthWrite: false, blending: AdditiveBlending, fog: false });
    softenOnGround(material, contact, LOBBY_CONTACT.mistFeather);
    const mist: Mesh<PlaneGeometry, MeshBasicMaterial> = new Mesh(new PlaneGeometry(LOBBY_STAGE.mistWidth, LOBBY_STAGE.mistHeight), material);
    mist.position.set((random() - 0.5) * LOBBY_STAGE.mistWidth * 0.5, LOBBY_STAGE.mistHeight * 0.5 - LOBBY_STAGE.mistLift, depth);
    mist.scale.x = layer % 2 === 0 ? 1 : -1;
    scene.add(mist);
    return mist;
  });

  let hero: RigInstance | null = null;
  let heroKey: string = '';
  const rimGlow: Color = new Color(LOBBY_STAGE.rimGlow);
  const size: Vector2 = new Vector2();
  const toCamera: Vector3 = new Vector3();
  let pipeline: LobbyPipeline | null = null;
  const dressing: SetDressing = createSetDressing(set, content, loader, contact, skirtGround(floor, groundDef), random);
  scene.add(dressing.lamps);
  let drawnOnce: boolean = false;
  let placing: Promise<void> | null = null;
  const pipelineFor = (renderer: WebGLRenderer): LobbyPipeline => {
    pipeline ??= createLobbyPipeline(renderer, scene, camera, sky.texture, pacer);
    return pipeline;
  };
  const placeDressing = async (made: LobbyPipeline, tier: QualityName): Promise<void> => {
    const group: Group = await dressing.build();
    await Promise.all([dressing.asSolid((): Promise<void> => made.compileInto(group)), made.warm(tier, window.devicePixelRatio, [group])]).catch((): void => undefined);
    scene.add(group);
    dressing.show(!drawnOnce);
  };
  const place = (made: LobbyPipeline, tier: QualityName): Promise<void> => {
    placing ??= placeDressing(made, tier).catch((): void => undefined);
    return placing;
  };
  const emotes = createLobbyEmotes(createGestureClips(fetchGestureClip(loader, turnGate(pacer)), LOBBY_CLIPS));
  let life: LobbyLife | null = null;
  const orbit: LobbyOrbit = createLobbyOrbit();
  const arrival: LobbyArrival = createLobbyArrival();
  let drawnAt: number = Number.NEGATIVE_INFINITY;
  let listening: boolean = false;
  const pointers: Map<number, { x: number; y: number; t: number }> = new Map<number, { x: number; y: number; t: number }>();
  const active = (): boolean => performance.now() - drawnAt < LOBBY_ORBIT.activeWithinMs;
  const spread = (): number => {
    const [first, second] = [...pointers.values()];
    return first === undefined || second === undefined ? 0 : Math.hypot(first.x - second.x, first.y - second.y);
  };
  const lift = (event: PointerEvent): void => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size === 0) release(orbit);
    take(event);
  };
  const listen = (target: Window): void => {
    if (listening) return;
    listening = true;
    target.addEventListener('pointerdown', (event: PointerEvent): void => {
      if (!active() || !fromStage(event)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, t: event.timeStamp });
      if (pointers.size === 1) grab(orbit);
      take(event);
    }, { capture: true });
    target.addEventListener('pointermove', (event: PointerEvent): void => {
      const last: { x: number; y: number; t: number } | undefined = pointers.get(event.pointerId);
      if (last === undefined || !active()) return;
      const before: number = spread();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, t: event.timeStamp });
      if (pointers.size === 1) orbitBy(orbit, event.clientX - last.x, event.clientY - last.y, Math.max(0, (event.timeStamp - last.t) / 1000));
      else if (before > 0) zoomBy(orbit, (spread() - before) * LOBBY_ORBIT.zoomPerWheelPixel * 2);
      take(event);
    }, { capture: true });
    target.addEventListener('pointerup', lift, { capture: true });
    target.addEventListener('pointercancel', lift, { capture: true });
    const root: HTMLElement | null = document.getElementById(LOBBY_STAGE.rootId);
    if (root === null) return;
    emotes.mount(root);
    root.addEventListener('wheel', (event: WheelEvent): void => {
      if (!active()) return;
      const action: LobbyWheel = lobbyWheel({ overStage: fromStage(event), pageZoom: event.ctrlKey, pageScrolls: root.scrollHeight > root.clientHeight });
      switch (action) {
        case 'pass':
          return;
        case 'block':
          event.preventDefault();
          return;
        case 'zoom':
          event.preventDefault();
          break;
        case 'zoomAndScroll':
          break;
      }
      zoomBy(orbit, -event.deltaY * LOBBY_ORBIT.zoomPerWheelPixel);
      take(event);
    }, { capture: true, passive: false });
  };

  const plantFeet = (rig: RigInstance, clip: AnimationClip): void => {
    const action = rig.mixer.clipAction(clip);
    rig.root.position.y = 0;
    const lows: number[] = [];
    let found: Footing | null = null;
    for (let sample: number = 0; sample < LOBBY_STAGE.footSamples; sample += 1) {
      action.time = (clip.duration * sample) / LOBBY_STAGE.footSamples;
      updateRigAnimation(rig, 0);
      found ??= footing(rig.root);
      const low: number = sample === 0 ? found.lowest : lowestOf(rig.root, found.low);
      if (Number.isFinite(low)) lows.push(low);
    }
    action.time = 0;
    rig.root.position.y = floorLift(lows, LOBBY_STAGE.soleClearance);
  };

  const cover: Mesh<PlaneGeometry, MeshBasicMaterial> = coverMesh();
  scene.add(cover);
  const veil: Spring = { x: 0, v: 0 };
  const presence: Spring = { x: 1, v: 0 };
  let shadowMesh: Object3D | null = null;
  let veiling: boolean = false;
  let wanted: LobbyLook | null = null;
  let waitingForWardrobe: number | null = null;
  const wardrobeSize = (): number => library.rigs.size + library.wearables.size;
  let heroAppearance: HeroAppearance | undefined;
  const gate: HeroGate = createHeroGate();

  const prep: HeroPrep = createHeroPrep(gate, (work: Promise<void>): Promise<boolean> => within(work, createBrowserTimers(), WARM_UP.compileWaitMs));

  const looksOf = (made: LobbyPipeline, rig: RigInstance, tier: QualityName): HeroLooks => ({
    faded(): Promise<void> {
      rig.setFade(LOBBY_STAGE.warmFade);
      return made.warm(tier, window.devicePixelRatio, []);
    },
    solid(): Promise<void> {
      unwarm(rig.root);
      rig.setFade(1);
      return made.warm(tier, window.devicePixelRatio, []);
    },
  });

  const readyHero = (made: LobbyPipeline, tier: QualityName): Promise<void> => prep.ready(hero === null ? null : looksOf(made, hero, tier));

  const rigFor = (loaded: LoadedRig, look: LobbyLook): RigInstance => {
    const secondaryMotion: boolean = look.rig === MAGE_RIG || content.player.heroes.some((entry: HeroDef): boolean => entry.rig === look.rig && plainHero(entry.id));
    return instantiateRig(loaded, library, { tint: content.player.tint, glow: content.player.color, ghost: null, feather: true, secondaryMotion, ...(look.appearance === undefined ? {} : { appearance: look.appearance }) });
  };

  let otherWork: Promise<void> = Promise.resolve();
  let rosterGeneration: number = 0;
  const warmedOthers: Set<string> = new Set<string>();

  const warmRig = async (made: LobbyPipeline, loaded: LoadedRig, look: LobbyLook, worn: Look, tier: QualityName): Promise<void> => {
    const rig: RigInstance = rigFor(loaded, look);
    try {
      rig.setWear(worn.wearables, worn.hidden);
      rig.setGear(worn.held);
      castShadows(rig.root);
      rig.setFade(LOBBY_STAGE.warmFade);
      await made.warm(tier, window.devicePixelRatio, [rig.root]);
      unwarm(rig.root);
      rig.setFade(1);
      await made.warm(tier, window.devicePixelRatio, [rig.root]);
    } finally {
      rig.dispose();
    }
  };

  const warmOther = async (made: LobbyPipeline, look: LobbyLook, tier: QualityName): Promise<void> => {
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    if (loaded === undefined) return;
    const worn: Look = lookOf(content, look.rig, heroBase(content, look.rig, look.appearance), look.equipped);
    const key: string = `${tier}#${look.rig}#${worn.wearables.join('|')}#${worn.held.join('|')}`;
    if (warmedOthers.has(key) || !hasWear(library, loaded.def.frame, worn.wearables, worn.held)) return;
    warmedOthers.add(key);
    try {
      await warmRig(made, loaded, look, worn, tier);
    } catch (error: unknown) {
      warmedOthers.delete(key);
      throw error;
    }
  };

  const ahead: HeroAhead = createHeroAhead((work: Promise<void>): Promise<boolean> => within(work, createBrowserTimers(), WARM_UP.compileWaitMs));

  const aheadBody = (made: LobbyPipeline, look: LobbyLook, tier: QualityName): AheadBody | null => {
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    const worn: Look = lookOf(content, look.rig, heroBase(content, look.rig, look.appearance), look.equipped);
    if (look.rig === wanted?.rig || loaded === undefined || !hasWear(library, loaded.def.frame, worn.wearables, worn.held)) return null;
    const rig: RigInstance = rigFor(loaded, look);
    rig.setWear(worn.wearables, worn.hidden);
    rig.setGear(worn.held);
    castShadows(rig.root);
    rig.setFade(1);
    return { warm: (): Promise<void> => made.warm(tier, window.devicePixelRatio, [rig.root]), dispose: (): void => rig.dispose() };
  };

  const stand = (look: LobbyLook): RigInstance | null => {
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    if (loaded === undefined) return null;
    if (hero !== null) {
      emotes.reset();
      hero.root.removeFromParent();
      hero.dispose();
    }
    const made: RigInstance = rigFor(loaded, look);
    made.root.rotation.y = LOBBY_STAGE.facing;
    castShadows(made.root);
    const roles: BodyRoles = bodyRoles(loaded.def.bodyParts);
    const mage: boolean = look.rig === MAGE_RIG;
    life = createLobbyLife(made.root, random(), mage ? { head: roles.head, torso: loaded.def.bodyParts['chest'] ?? roles.torso } : roles, mage || look.rig === 'hero_man');
    if (shadowMesh === null) {
      shadowMesh = contactShadow();
      scene.add(shadowMesh);
    }
    scene.add(made.root);
    hero = made;
    heroAppearance = look.appearance;
    heroKey = '';
    return made;
  };

  const wear = (rig: RigInstance, look: LobbyLook, underCover: boolean = false): void => {
    if (look.appearance !== undefined && look.appearance !== heroAppearance) {
      rig.setAppearance(look.appearance);
      heroAppearance = look.appearance;
    }
    const worn: Look = lookOf(content, look.rig, heroBase(content, look.rig, look.appearance), look.equipped);
    const lookKey: string = `${look.rig}#${worn.wearables.join('|')}#${worn.held.join('|')}#${library.wearables.size}`;
    if (lookKey === heroKey) return;
    emotes.reset();
    heroKey = lookKey;
    gate.change(holdFor(presence.x, LOBBY_STAGE.presenceGone, underCover));
    rig.setWear(worn.wearables, worn.hidden);
    rig.setGear(worn.held);
    castShadows(rig.root);
    rig.restoreSecondaryMotion?.();
    rig.mixer.stopAllAction();
    const clip: AnimationClip = lobbyIdle(rig, look.equipped.weapon !== null);
    rig.mixer.clipAction(clip).play();
    plantFeet(rig, clip);
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    if (loaded !== undefined) emotes.dress(rig, loaded, clip, worn.held);
  };

  const dress = (look: LobbyLook): void => {
    wanted = look;
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    const worn: Look = lookOf(content, look.rig, heroBase(content, look.rig, look.appearance), look.equipped);
    if (loaded === undefined || !hasWear(library, loaded.def.frame, worn.wearables, [])) {
      waitingForWardrobe = wardrobeSize();
      veiling = false;
      return;
    }
    waitingForWardrobe = null;
    if (hero === null) {
      const made: RigInstance | null = stand(look);
      if (made !== null) wear(made, look);
      return;
    }
    const bodyChanged: boolean = hero.def.id !== look.rig || (heroAppearance === undefined) !== (look.appearance === undefined);
    if (bodyChanged && presence.x <= LOBBY_STAGE.presenceGone) {
      const made: RigInstance | null = stand(look);
      if (made !== null) wear(made, look);
      veiling = false;
      return;
    }
    if (bodyChanged) {
      veiling = true;
      return;
    }
    veiling = false;
    wear(hero, look);
  };

  const stepPresence = (dt: number): void => {
    const shown: number = Math.min(1, Math.max(0, stepSpring(presence, gate.hold === 'presence' ? 0 : 1, LOBBY_STAGE.presenceSpring.freq, LOBBY_STAGE.presenceSpring.damping, dt)));
    lights.shadows(shown);
    shadowMesh?.scale.setScalar(Math.max(LOBBY_STAGE.presenceGone, shown));
    if (hero === null) return;
    if (!prep.running) hero.setFade(shown);
    hero.root.visible = shown > LOBBY_STAGE.presenceGone && gate.hold !== 'cover';
  };

  const stepVeil = (dt: number): void => {
    const covered: number = Math.min(1, Math.max(0, stepSpring(veil, veiling || gate.hold === 'cover' ? 1 : 0, LOBBY_STAGE.swapSpring.freq, LOBBY_STAGE.swapSpring.damping, dt)));
    if (veiling && covered >= LOBBY_STAGE.swapAt && wanted !== null) {
      const made: RigInstance | null = stand(wanted);
      if (made !== null) wear(made, wanted, true);
      veiling = false;
    }
    cover.visible = covered > LOBBY_STAGE.swapClear;
    cover.material.opacity = covered;
    cover.quaternion.copy(camera.quaternion);
    cover.position.set(0, LOBBY_STAGE.coverHeight, 0).addScaledVector(toCamera.copy(camera.position).setY(LOBBY_STAGE.coverHeight).normalize(), LOBBY_STAGE.coverAhead);
  };

  return {
    dress,
    arrival,
    render(renderer: WebGLRenderer, dt: number, tier: QualityName, devicePixelRatio: number): boolean {
      if (document.hidden) return false;
      if (wanted !== null && waitingForWardrobe !== null && waitingForWardrobe !== wardrobeSize()) dress(wanted);
      lights.step(dt);
      mists.forEach((mist: Mesh<PlaneGeometry, MeshBasicMaterial>, index: number): void => {
        mist.position.x += LOBBY_STAGE.mistDrift * dt * (index % 2 === 0 ? 1 : -1) * (1 + index * 0.12);
        if (Math.abs(mist.position.x) > LOBBY_STAGE.mistWidth * 0.5) mist.position.x = -mist.position.x * 0.9;
        mist.rotation.y = Math.atan2(camera.position.x - mist.position.x, camera.position.z - mist.position.z);
      });
      if (hero !== null) {
        emotes.step(dt);
        updateRigAnimation(hero, dt);
        life?.step(dt, motion.matches ? 0 : emotes.resting());
        hero.stepSecondaryMotion?.(dt, 0, 0, motion.matches);
        hero.stepWear(dt);
        hero.root.rotation.y = LOBBY_STAGE.facing;
      }
      listen(window);
      drawnAt = performance.now();
      const view: OrbitView = stepOrbit(orbit, dt);
      camera.position.set(view.x, view.y, view.z);
      if (gate.hold !== 'none') void readyHero(pipelineFor(renderer), tier);
      stepVeil(dt);
      stepPresence(dt);
      const lobby: HTMLElement | null = document.getElementById(LOBBY_STAGE.rootId);
      lobby?.style.setProperty(LOBBY_STAGE.zoomProperty, view.zoom.toFixed(3));
      camera.lookAt(0, view.lookHeight, 0);
      renderer.getSize(size);
      if (size.x <= 0 || size.y <= 0) return false;
      camera.aspect = size.x / size.y;
      const framing: Framing = arrivingFraming(lobbyFraming(size.x, size.y), arrival.step(dt, motion.matches));
      camera.zoom = framing.zoom;
      camera.setViewOffset(size.x, size.y, (0.5 - framing.across) * size.x, framing.down * size.y, size.x, size.y);
      camera.updateProjectionMatrix();
      shaft.step(dt, camera);
      const lightning: number = dressing.step(dt, camera);
      lights.flash(lightning);
      sky.flash(lightning);
      sky.draw(renderer, dt, size.x, size.y, devicePixelRatio);
      RIM_LIGHT.value.copy(rimGlow);
      pipelineFor(renderer).render(tier, devicePixelRatio);
      drawnOnce = true;
      return true;
    },
    steered(): boolean {
      return active() && steered(orbit);
    },
    preparing(): boolean {
      return active() && (veiling || gate.hold !== 'none' || ahead.running);
    },
    release(): void {
      rosterGeneration += 1;
      ahead.release();
      emotes.reset();
      pipeline?.release();
      sky.release();
    },
    async warm(renderer: WebGLRenderer, tier: QualityName): Promise<void> {
      if (hero === null && wanted !== null) dress(wanted);
      const made: LobbyPipeline = pipelineFor(renderer);
      await Promise.all([sky.compile(renderer), made.warm(tier, window.devicePixelRatio, []), placedWithin(dressing.build(), place(made, tier), createBrowserTimers(), QUALITY_TIERS[tier].entryWaitMs)]);
      await readyHero(made, tier);
    },
    warmOthers(renderer: WebGLRenderer, tier: QualityName, looks: readonly LobbyLook[]): Promise<void> {
      const made: LobbyPipeline = pipelineFor(renderer);
      const generation: number = ++rosterGeneration;
      for (const look of looks) {
        otherWork = otherWork.then((): Promise<void> => {
          if (generation !== rosterGeneration || look.rig === wanted?.rig) return Promise.resolve();
          return warmOther(made, look, tier);
        }).catch((): void => undefined);
      }
      return otherWork;
    },
    warmAhead(renderer: WebGLRenderer, tier: QualityName, look: LobbyLook): Promise<void> {
      return ahead.ready(look.rig, (): AheadBody | null => aheadBody(pipelineFor(renderer), look, tier));
    },
  };
}
