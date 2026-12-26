import type { Group, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { AdditiveBlending, Color, DataTexture, Fog, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, Vector2 } from 'three';
import type { Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, SurfaceDef } from '../../sim/content/types.ts';
import type { Look } from '../../sim/wear.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { hasWear, RIM_LIGHT } from '../render/character-loader.ts';
import { MOON_EDGE } from '../render/moon-edge.ts';
import type { CharacterLibrary, LoadedRig } from '../render/character-loader.ts';
import { contactShadow } from '../render/contact-shadow.ts';
import { surfaceMaterial } from '../render/surfaces.ts';
import type { QualityName } from '../mobile/quality.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { createLobbyEmotes, LOBBY_CLIPS } from './lobby-emotes.ts';
import { createGestureClips, fetchGestureClip } from '../render/gesture-clips.ts';
import { turnGate, type FramePacer } from '../render/paced-work.ts';
import { loadStormPicture } from './lobby-storm.ts';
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
import type { LobbyDetail } from './lobby-detail.ts';
import { createLobbyLights } from './lobby-lights.ts';
import type { LobbyLights } from './lobby-lights.ts';
import { createLobbyMist } from './lobby-mist.ts';
import { bodyKey, createLobbyBody, wornLook } from './lobby-body.ts';
import type { LobbyBody, LobbyLook } from './lobby-body.ts';
import type { LobbyMist } from './lobby-mist.ts';
import { anotherAsked, createLobbyGather, LOBBY_GATHER } from './lobby-gather.ts';
import type { LobbyGather } from './lobby-gather.ts';
import { arrivalLight, arrivingFraming, carriedFraming, createLobbyArrival } from './lobby-arrival.ts';
import type { LobbyArrival } from './lobby-arrival.ts';
import { createLobbyOrbit, grab, LOBBY_ORBIT, lobbyWheel, orbitBy, release, steered, stepOrbit, zoomBy } from './lobby-orbit.ts';
import type { LobbyOrbit, LobbyWheel, OrbitView } from './lobby-orbit.ts';
import { createHeroCast } from './hero-cast.ts';
import type { HeroCast } from './hero-cast.ts';
import type { PeekedCharacter } from './character-peek.ts';
import { within } from '../bounded-wait.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { placedWithin, WARM_UP } from '../render/warm-up.ts';
import { REDUCED_MOTION } from '../render/effect-kit.ts';

export const LOBBY_STAGE = {
  background: 0x05070b,
  fov: 18,
  cameraHeight: 0.88,
  cameraDistance: 10.2,
  lookHeight: 1.02,
  near: 0.1,
  far: 96,
  rimGlow: 0x000000,
  groundWet: 0.12,
  groundShade: 0.6,
  groundRelief: 0.85,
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
  heldBodies: { desktop: 7, mobile: 6 },
} as const;

export const LOBBY_ORBIT_UI: string = '.lobby-column, .lobby-side, .lobby-sheet, .lobby-ladder, .lobby-dock, #title, button, a, input, select, textarea, [role="dialog"]:not(#lobby)';

export const LOBBY_FRAMING = {
  wide: { across: 0.66, down: -0.01, zoom: 1.2 },
  tall: { across: 0.5, down: 0.232, zoom: 0.62 },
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

export interface LobbyStage {
  dress(look: LobbyLook, whole?: boolean): void;
  render(renderer: WebGLRenderer, dt: number, tier: QualityName, devicePixelRatio: number): boolean;
  readonly arrival: LobbyArrival;
  warm(renderer: WebGLRenderer, tier: QualityName): Promise<void>;
  prepareOthers(others: readonly PeekedCharacter[], load: (character: PeekedCharacter) => Promise<void>): Promise<void>;
  prepare(look: LobbyLook): Promise<void>;
  steered(): boolean;
  preparing(): boolean;
  release(): void;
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

function fromStage(event: Event): boolean {
  return !(event.target instanceof Element && event.target.closest(LOBBY_ORBIT_UI) !== null);
}

function take(event: Event): void {
  event.stopImmediatePropagation();
}

function fits(look: LobbyLook, body: LobbyBody): boolean {
  return body.rigId === look.rig && body.shaped === (look.appearance !== undefined);
}

export function createLobbyStage(content: Content, library: CharacterLibrary, loader: GLTFLoader, pacer: FramePacer, detail: () => LobbyDetail, random: () => number = Math.random): LobbyStage {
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

  const rimGlow: Color = new Color(LOBBY_STAGE.rimGlow);
  const size: Vector2 = new Vector2();
  let pipeline: LobbyPipeline | null = null;
  const dressing: SetDressing = createSetDressing(set, content, loader, contact, skirtGround(floor, groundDef), random);
  scene.add(dressing.lamps);
  let drawnOnce: boolean = false;
  let placing: Promise<void> | null = null;
  const pipelineFor = (renderer: WebGLRenderer): LobbyPipeline => {
    pipeline ??= createLobbyPipeline(renderer, scene, camera, sky.texture, pacer, detail, loadStormPicture);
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
  const orbit: LobbyOrbit = createLobbyOrbit();
  const arrival: LobbyArrival = createLobbyArrival();
  const gather: LobbyGather = createLobbyGather();
  let gathered: number = 0;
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

  let tierShown: QualityName = 'desktop';
  const waitingForPipeline: ((made: LobbyPipeline) => void)[] = [];
  const pipelineOpened = (): Promise<LobbyPipeline> => (pipeline === null ? new Promise<LobbyPipeline>((resolve: (made: LobbyPipeline) => void): void => void waitingForPipeline.push(resolve)) : Promise.resolve(pipeline));
  const opened = (renderer: WebGLRenderer, tier: QualityName): LobbyPipeline => {
    tierShown = tier;
    const made: LobbyPipeline = pipelineFor(renderer);
    for (const tell of waitingForPipeline.splice(0, waitingForPipeline.length)) tell(made);
    return made;
  };
  let shadowMesh: Object3D | null = null;
  let wanted: LobbyLook | null = null;
  let wantedWhole: boolean = false;
  let waitingForWardrobe: number | null = null;
  const wardrobeSize = (): number => library.rigs.size + library.wearables.size + library.attachments.size;
  const lookAlive = (body: LobbyBody): void => {
    if (cast.lead === body) emotes.dress(body.rig, body.loaded, body.held);
  };
  let leading: string | null = null;
  const cast: HeroCast<LobbyBody> = createHeroCast<LobbyBody>({
    capacity: (): number => LOBBY_STAGE.heldBodies[tierShown],
    leads(body: LobbyBody): void {
      if (shadowMesh === null) {
        shadowMesh = contactShadow();
        scene.add(shadowMesh);
      }
      lookAlive(body);
      if (leading !== null && leading !== body.rigId && active() && !motion.matches) dressing.strike();
      leading = body.rigId;
    },
    failed: (error: unknown): void => warnInConsole(`Preparing a character for the lobby failed: ${String(error)}`),
  });

  const loadedFor = (look: LobbyLook, held: boolean): LoadedRig | null => {
    const loaded: LoadedRig | undefined = library.rigs.get(look.rig);
    const worn: Look = wornLook(content, look);
    return loaded !== undefined && hasWear(library, loaded.def.frame, worn.wearables, held ? worn.held : []) ? loaded : null;
  };

  const bodyFor = (loaded: LoadedRig, look: LobbyLook): LobbyBody => createLobbyBody({
    content,
    library,
    loaded,
    look,
    seed: random(),
    turn: (): Promise<void> => pacer.next(),
    async warm(root: Object3D): Promise<void> {
      const made: LobbyPipeline = await pipelineOpened();
      await within(made.warm(tierShown, window.devicePixelRatio, [root], active()), createBrowserTimers(), WARM_UP.compileWaitMs);
    },
    stage: (root: Object3D): void => void scene.add(root),
    worn: lookAlive,
  });

  const dress = (look: LobbyLook, whole: boolean = false): void => {
    wanted = look;
    wantedWhole = whole;
    const loaded: LoadedRig | null = loadedFor(look, whole);
    if (loaded === null) {
      waitingForWardrobe = wardrobeSize();
      return;
    }
    waitingForWardrobe = null;
    const next: string = bodyKey(content, library, look);
    const standing: LobbyBody | null = cast.wanted;
    const restyled: LobbyBody | null = standing !== null && fits(look, standing) ? standing : cast.find((body: LobbyBody): boolean => body.live && fits(look, body));
    if (restyled !== null && (look.live === true || (!active() && !cast.has(next)))) {
      restyled.wear(look);
      cast.rename(restyled, next);
    }
    cast.want(next, (): LobbyBody => bodyFor(loaded, look), active());
  };

  const prepare = (look: LobbyLook): Promise<void> => {
    const loaded: LoadedRig | null = loadedFor(look, true);
    return loaded === null ? Promise.resolve() : cast.ahead(bodyKey(content, library, look), (): LobbyBody => bodyFor(loaded, look));
  };

  let rosterGeneration: number = 0;
  const prepareOthers = async (others: readonly PeekedCharacter[], load: (character: PeekedCharacter) => Promise<void>): Promise<void> => {
    rosterGeneration += 1;
    const generation: number = rosterGeneration;
    const next = async (index: number): Promise<void> => {
      const other: PeekedCharacter | undefined = others[index];
      if (other === undefined || generation !== rosterGeneration) return;
      await load(other).catch((): void => undefined);
      if (generation === rosterGeneration) await prepare(other.look);
      await next(index + 1);
    };
    await next(0);
  };

  const awaited = (): boolean => active() && (cast.awaiting || (waitingForWardrobe !== null && anotherAsked(wanted, cast.lead?.rigId ?? null)));

  const stepCast = (dt: number): void => {
    const share: number = cast.step(dt, motion.matches);
    lights.shadows(share);
    shadowMesh?.scale.setScalar(1 - cast.absence);
    emotes.step(dt);
    for (const body of cast.staged()) body.step(dt, body === cast.lead ? emotes.resting() : 1, motion.matches);
  };

  return {
    dress,
    arrival,
    render(renderer: WebGLRenderer, dt: number, tier: QualityName, devicePixelRatio: number): boolean {
      if (document.hidden) return false;
      if (wanted !== null && waitingForWardrobe !== null && waitingForWardrobe !== wardrobeSize()) dress(wanted, wantedWhole);
      lights.step(dt);
      mists.forEach((mist: Mesh<PlaneGeometry, MeshBasicMaterial>, index: number): void => {
        mist.position.x += LOBBY_STAGE.mistDrift * dt * (index % 2 === 0 ? 1 : -1) * (1 + index * 0.12);
        if (Math.abs(mist.position.x) > LOBBY_STAGE.mistWidth * 0.5) mist.position.x = -mist.position.x * 0.9;
        mist.rotation.y = Math.atan2(camera.position.x - mist.position.x, camera.position.z - mist.position.z);
      });
      stepCast(dt);
      listen(window);
      drawnAt = performance.now();
      const view: OrbitView = stepOrbit(orbit, dt, motion.matches);
      camera.position.set(view.x, view.y, view.z);
      const lobby: HTMLElement | null = document.getElementById(LOBBY_STAGE.rootId);
      lobby?.style.setProperty(LOBBY_STAGE.zoomProperty, view.zoom.toFixed(3));
      camera.lookAt(0, view.lookHeight, 0);
      renderer.getSize(size);
      if (size.x <= 0 || size.y <= 0) return false;
      camera.aspect = size.x / size.y;
      const arrived: number = arrival.step(dt, motion.matches);
      const framing: Framing = carriedFraming(arrivingFraming(lobbyFraming(size.x, size.y), arrived), arrival.carried);
      camera.zoom = framing.zoom;
      camera.setViewOffset(size.x, size.y, (0.5 - framing.across) * size.x, framing.down * size.y, size.x, size.y);
      camera.updateProjectionMatrix();
      gathered = gather.step(dt, awaited(), motion.matches);
      shaft.step(dt, camera, Math.max(cast.absence, gathered, arrivalLight(arrived)));
      const { bothClouds, sky: skyDetail }: LobbyDetail = detail();
      const lightning: number = dressing.step(dt, camera, motion.matches, bothClouds);
      lights.flash(lightning);
      sky.flash(lightning);
      sky.draw(renderer, dt, size.x, size.y, devicePixelRatio, skyDetail);
      RIM_LIGHT.value.copy(rimGlow);
      MOON_EDGE.value.setRGB(0, 0, 0);
      opened(renderer, tier).render(tier, devicePixelRatio);
      drawnOnce = true;
      return waitingForWardrobe === null && cast.lead !== null && cast.lead === cast.wanted;
    },
    steered(): boolean {
      return active() && steered(orbit);
    },
    preparing(): boolean {
      return active() && (cast.busy || gathered > LOBBY_GATHER.gone);
    },
    release(): void {
      rosterGeneration += 1;
      cast.release();
      emotes.reset();
      arrival.settle();
      pipeline?.release();
      sky.release();
    },
    async warm(renderer: WebGLRenderer, tier: QualityName): Promise<void> {
      if (cast.wanted === null && wanted !== null) dress(wanted);
      const made: LobbyPipeline = opened(renderer, tier);
      await Promise.all([sky.compile(renderer), made.warm(tier, window.devicePixelRatio, []), cast.settled(), placedWithin(dressing.build(), place(made, tier), createBrowserTimers(), QUALITY_TIERS[tier].entryWaitMs)]);
    },
    prepareOthers,
    prepare,
  };
}
