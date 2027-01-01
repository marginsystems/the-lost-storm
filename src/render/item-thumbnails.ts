import { finishArmour } from './armour-finish.ts';
import type { AnimationClip, Material, Object3D, Texture, WebGLRenderTarget } from 'three';
import { ACESFilmicToneMapping, Box3, BufferAttribute, BufferGeometry, Color, InterleavedBufferAttribute, DirectionalLight, Group, Mesh, MeshStandardMaterial, OrthographicCamera, PMREMGenerator, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Timers } from '../backend/backend.ts';
import { GPU } from '../gpu-release.ts';
import type { GpuQueue } from './gpu-fence.ts';
import { STUDIO_UPLOADS, studioPacer, studioQueue } from './studio-uploads.ts';
import { bakedInSteps } from './baked-in-steps.ts';
import { askAnisotropyLimit } from '../three-kit/anisotropy-limit.ts';
import { holdPrograms } from '../three-kit/held-programs.ts';
import { installLinkReady } from '../three-kit/link-ready.ts';
import { nextPoseTick } from '../three-kit/pose-once.ts';
import { checkShaders } from '../three-kit/shader-checks.ts';
import { wearKey } from '../../sim/wear.ts';
import type { Picture } from '../../sim/pictures.ts';
import type { PictureView } from '../../sim/content/types.ts';
import type { Look } from '../../sim/wear.ts';
import type { CharacterLibrary, LoadedAttachment, LoadedRig, LoadedWearable, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { boundsOf, FRAMING, framing } from './item-framing.ts';
import { withoutMoonEdge } from './moon-edge.ts';
import type { Keepsake } from './keepsake.ts';
import { createKeepsake } from './keepsake.ts';
import { KEEPSAKE_MODELS } from './keepsake-models.ts';
import { BARE_SKIN, isFittedSkin } from './bare-skin.ts';
import type { FramePacer } from './paced-work.ts';
import { browserPacer } from './paced-work.ts';
import type { FirstDraws } from './picture-first-draw.ts';
import { createFirstDraws } from './picture-first-draw.ts';
import { primeReady } from './picture-shaders.ts';
import type { TextureUploader } from './warm-up.ts';
import type { TextureStrips } from '../three-kit/strip-upload.ts';
import { stripUpload } from '../three-kit/strip-upload.ts';
import { texturesOf, uploadPaced } from './warm-up.ts';
import type { PictureReader } from './picture-reader.ts';
import { createPictureReader, snapCanvas } from './picture-reader.ts';
import { launchPictureWorker } from './picture-worker-launch.ts';
import { pictureRows } from './picture-lift.ts';
import { readPixelsLater } from './pixel-readback.ts';
import { encodePng } from './png.ts';
import { withZoneBounceSuspended } from './zone-bounce.ts';

export const THUMBNAIL = {
  size: 128,
  padding: 0.1,
  diagonal: -Math.PI / 4,
  turn: 0.45,
  aboveLie: Math.PI / 2 - 0.35,
  aboveRoll: Math.PI / 4,
  exposure: 1.1,
  environment: 0.55,
  environmentBlur: 0.04,
  distance: 20,
  keyColor: 0xfff0dc,
  keyIntensity: 3.4,
  keyX: -3,
  keyY: 4,
  keyZ: 5,
  fillColor: 0x8fb4ff,
  fillIntensity: 1.6,
  fillX: 4,
  fillY: -1.5,
  fillZ: 3,
  wornTurn: -0.5,
  wornTilt: 0.12,
  headTilt: 0.42,
  headTurn: 0.5,
  charmTilt: 0.18,
  charmTurn: -0.25,
  gloveRaise: Math.PI / 2,
  gloveTurn: 1.05,
  gloveLean: -0.32,
  gloveUnder: 0.2,
  gapMs: 0,
} as const;

export const PORTRAIT = {
  width: 480,
  height: 720,
  facing: -0.34,
  padding: 0.06,
} as const;

export const STUDIO_CANVAS = {
  width: Math.max(THUMBNAIL.size, PORTRAIT.width),
  height: Math.max(THUMBNAIL.size, PORTRAIT.height),
} as const;

export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function viewportRegion(canvasHeight: number, width: number, height: number): Region {
  return { x: 0, y: canvasHeight - height, width, height };
}

export type ItemThumbnails = ReadonlyMap<string, string>;

export interface PortraitLook {
  readonly tint: string;
  readonly glow: string;
}

interface Shot {
  readonly name: string;
  readonly posed: Group;
  readonly frame: (model: Group) => Box3;
}

export function oneAtATime<T>(items: readonly T[], timers: Timers, ms: number, work: (item: T) => Promise<void>): Promise<void> {
  return items.reduce(
    (previous: Promise<void>, item: T): Promise<void> =>
      previous
        .then((): Promise<void> => new Promise<void>((resolve: () => void): void => {
          timers.after(ms, resolve);
        }))
        .then((): Promise<void> => work(item)),
    Promise.resolve(),
  );
}

async function readHere(renderer: WebGLRenderer, width: number, height: number, pacer: FramePacer): Promise<Blob | null> {
  const gl: WebGLRenderingContext | WebGL2RenderingContext = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) return null;
  const pixels: Uint8Array | null = await readPixelsLater(gl, { x: 0, y: 0, width, height }, pacer);
  if (pixels === null) return null;
  try {
    return await encodePng(pictureRows(pixels, width, height), width, height);
  } catch {
    return null;
  }
}

function pose(template: Object3D, view: PictureView): Group {
  const model: Object3D = template.clone(true);
  const turned: Group = new Group();
  const diagonal: Group = new Group();
  switch (view) {
    case 'side':
      turned.rotation.y = THUMBNAIL.turn;
      diagonal.rotation.z = THUMBNAIL.diagonal;
      break;
    case 'above':
      turned.rotation.x = THUMBNAIL.aboveLie;
      diagonal.rotation.z = THUMBNAIL.aboveRoll;
      break;
  }
  turned.add(model);
  diagonal.add(turned);
  return diagonal;
}

function side(geometry: BufferGeometry): { readonly from: number; readonly inner: number; readonly outer: number } | null {
  const positions: unknown = geometry.getAttribute('position');
  if (!(positions instanceof BufferAttribute) && !(positions instanceof InterleavedBufferAttribute)) return null;
  let least: number = Infinity;
  let most: number = -Infinity;
  for (let index: number = 0; index < positions.count; index += 1) {
    least = Math.min(least, positions.getX(index));
    most = Math.max(most, positions.getX(index));
  }
  if (most <= least) return null;
  const from: number = (least + most) / 2 + ((most - least) / 2) * FRAMING.gloveFrom;
  let inner: number = most;
  for (let index: number = 0; index < positions.count; index += 1) {
    const x: number = positions.getX(index);
    if (x >= from) inner = Math.min(inner, x);
  }
  return { from, inner, outer: most };
}

type Readable = BufferAttribute | InterleavedBufferAttribute;

function readable(geometry: BufferGeometry, name: string): Readable | null {
  const held: unknown = geometry.getAttribute(name);
  return held instanceof BufferAttribute || held instanceof InterleavedBufferAttribute ? held : null;
}

export function beyond(geometry: BufferGeometry, cut: number): BufferGeometry {
  const kept: BufferGeometry = new BufferGeometry();
  const positions: Readable | null = readable(geometry, 'position');
  if (positions === null) return kept;
  const { index } = geometry;
  const total: number = index === null ? positions.count : index.count;
  const vertexAt = (corner: number): number => (index === null ? corner : index.getX(corner));
  const corners: number[] = [];
  for (let corner: number = 0; corner + 2 < total; corner += 3) {
    const triangle: readonly number[] = [vertexAt(corner), vertexAt(corner + 1), vertexAt(corner + 2)];
    if (triangle.every((vertex: number): boolean => positions.getX(vertex) >= cut)) corners.push(...triangle);
  }
  for (const name of ['position', 'normal', 'uv']) {
    const source: Readable | null = readable(geometry, name);
    if (source === null) continue;
    const values: Float32Array = new Float32Array(corners.length * source.itemSize);
    corners.forEach((vertex: number, place: number): void => {
      for (let part: number = 0; part < source.itemSize; part += 1) values[place * source.itemSize + part] = source.getComponent(vertex, part);
    });
    kept.setAttribute(name, new BufferAttribute(values, source.itemSize));
  }
  return kept;
}

interface Made {
  readonly materials: Material[];
  readonly geometries: BufferGeometry[];
}

function discard(made: Made, keepsakes: readonly Keepsake[]): void {
  for (const material of made.materials) material.dispose();
  for (const geometry of made.geometries) geometry.dispose();
  for (const keepsake of keepsakes) keepsake.dispose();
}

function tinted(source: MeshStandardMaterial, tint: string, made: Made): MeshStandardMaterial {
  const material: MeshStandardMaterial = source.clone();
  material.color.multiply(new Color(tint));
  made.materials.push(material);
  return material;
}

function dressed(wearable: LoadedWearable, skinTint: string, made: Made): Group {
  const glove: boolean = wearable.def.region === 'hands';
  const turned: Group = new Group();
  if (glove) turned.rotation.set(0, 0, THUMBNAIL.gloveRaise);
  else if (wearable.def.region === 'head') turned.rotation.set(THUMBNAIL.headTilt, THUMBNAIL.headTurn, 0);
  else if (wearable.def.region === 'neck') turned.rotation.set(THUMBNAIL.charmTilt, THUMBNAIL.charmTurn, 0);
  else turned.rotation.set(THUMBNAIL.wornTilt, THUMBNAIL.wornTurn, 0);
  let cuff: { readonly from: number; readonly inner: number; readonly outer: number } | null = null;
  for (const piece of wearable.pieces) {
    if (!(piece.material instanceof MeshStandardMaterial) || isFittedSkin(wearable.def, piece.material.name)) continue;
    cuff ??= side(piece.geometry);
    const material: MeshStandardMaterial = tinted(piece.material, wearable.def.tint, made);
    finishArmour(material, piece.geometry, wearable);
    turned.add(new Mesh(piece.geometry, material));
  }
  if (cuff !== null) {
    const cut: number = cuff.outer - (cuff.outer - cuff.inner) * THUMBNAIL.gloveUnder;
    for (const piece of wearable.iconWith) {
      if (!(piece.material instanceof MeshStandardMaterial)) continue;
      const hand: BufferGeometry = beyond(piece.geometry, cut);
      made.geometries.push(hand);
      turned.add(new Mesh(hand, tinted(piece.material, piece.material.name === BARE_SKIN ? skinTint : wearable.def.tint, made)));
    }
  }
  const upright: Group = new Group();
  if (glove) upright.rotation.set(0, THUMBNAIL.gloveTurn, THUMBNAIL.gloveLean, 'ZYX');
  upright.add(turned);
  return upright;
}

const BOOK_SHOT = {
  lie: 0.72,
  turn: -0.55,
  roll: -0.22,
} as const;

function bookPose(keepsake: Keepsake): Group {
  const upright: Group = new Group();
  upright.rotation.set(Math.PI / 2 - BOOK_SHOT.lie, 0, 0);
  upright.add(keepsake.group);
  const turned: Group = new Group();
  turned.rotation.y = BOOK_SHOT.turn;
  turned.add(upright);
  const rolled: Group = new Group();
  rolled.rotation.z = BOOK_SHOT.roll;
  rolled.add(turned);
  return rolled;
}

export interface Turntable {
  draw(angle: number, target: HTMLCanvasElement): boolean;
  dispose(): void;
}

export interface StudioFigure {
  step(dt: number): void;
  dispose(): void;
}

export interface StudioPreview {
  draw(dt: number, target: HTMLCanvasElement, width: number, height: number): boolean;
  dispose(): void;
}

export type StudioBuilder = (scene: Scene, camera: OrthographicCamera) => StudioFigure;

export interface ThumbnailStudio {
  paint(frame: string, pictures: readonly Picture[]): Promise<ItemThumbnails>;
  readonly preview: (build: StudioBuilder) => Promise<StudioPreview>;
  turntable(rig: LoadedRig, look: Look, colours: PortraitLook): Promise<Turntable>;
  learn(frame: string, picture: Picture): Promise<void>;
  prime(): number;
}

export function standingIdle(rig: RigInstance): AnimationClip {
  if (rig.armed()) return rig.stance()?.idle ?? rig.clips.idle;
  return rig.clips.unarmed?.idle ?? rig.clips.idle;
}

function fit(camera: OrthographicCamera, size: Vector3, width: number, height: number, padding: number): void {
  const aspect: number = width / height;
  const halfHeight: number = Math.max(size.y / 2, size.x / 2 / aspect) * (1 + padding);
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.updateProjectionMatrix();
}

export function turnWidth(size: Vector3): number {
  return Math.hypot(size.x, size.z);
}

interface Studio {
  readonly renderer: WebGLRenderer;
  readonly firstDraws: FirstDraws;
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly environment: Texture;
  readonly uploaded: WeakMap<Texture, number>;
  readonly queue: GpuQueue;
}

function framed(renderer: WebGLRenderer, width: number, height: number): Region {
  const canvas: HTMLCanvasElement = renderer.domElement;
  if (canvas.width < width || canvas.height < height) renderer.setSize(Math.max(canvas.width, width), Math.max(canvas.height, height), false);
  renderer.setViewport(0, 0, width, height);
  return viewportRegion(canvas.height, width, height);
}

function copyRegion(source: HTMLCanvasElement, region: Region, target: HTMLCanvasElement): boolean {
  if (target.width !== region.width || target.height !== region.height) {
    target.width = region.width;
    target.height = region.height;
  }
  const context: CanvasRenderingContext2D | null = target.getContext('2d');
  if (context === null) return false;
  context.clearRect(0, 0, region.width, region.height);
  context.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
  return true;
}

function litScene(environment: Texture): Scene {
  const scene: Scene = new Scene();
  scene.environment = environment;
  scene.environmentIntensity = THUMBNAIL.environment;
  const key: DirectionalLight = new DirectionalLight(THUMBNAIL.keyColor, THUMBNAIL.keyIntensity);
  key.position.set(THUMBNAIL.keyX, THUMBNAIL.keyY, THUMBNAIL.keyZ);
  const fill: DirectionalLight = new DirectionalLight(THUMBNAIL.fillColor, THUMBNAIL.fillIntensity);
  fill.position.set(THUMBNAIL.fillX, THUMBNAIL.fillY, THUMBNAIL.fillZ);
  scene.add(key, fill);
  return scene;
}

function studioCamera(): OrthographicCamera {
  const camera: OrthographicCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, THUMBNAIL.distance * 2);
  camera.position.set(0, 0, THUMBNAIL.distance);
  return camera;
}

function studioUploader(renderer: WebGLRenderer): TextureUploader {
  return {
    initTexture(texture: Texture): void {
      renderer.initTexture(texture);
    },
    strips(texture: Texture): TextureStrips | null {
      return stripUpload(renderer, texture);
    },
    maxTextureSize: renderer.capabilities.maxTextureSize,
  };
}

async function openStudio(pacer: FramePacer): Promise<Studio> {
  const renderer: WebGLRenderer = new WebGLRenderer({ alpha: true, antialias: true });
  checkShaders(renderer, import.meta.env.DEV);
  GPU.hold((): void => renderer.forceContextLoss());
  const context: WebGLRenderingContext | WebGL2RenderingContext = renderer.getContext();
  if (context instanceof WebGL2RenderingContext) installLinkReady(context);
  askAnisotropyLimit(renderer);
  renderer.setPixelRatio(1);
  renderer.setSize(STUDIO_CANVAS.width, STUDIO_CANVAS.height, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = THUMBNAIL.exposure;

  const firstDraws: FirstDraws = createFirstDraws(renderer);
  const generator: PMREMGenerator = new PMREMGenerator(renderer);
  const room: RoomEnvironment = new RoomEnvironment();
  const queue: GpuQueue = studioQueue(context);
  const reflections: WebGLRenderTarget = await bakedInSteps(renderer, (): WebGLRenderTarget => generator.fromScene(room, THUMBNAIL.environmentBlur), studioPacer(pacer, queue), [generator, room]);
  return {
    renderer,
    firstDraws,
    scene: litScene(reflections.texture),
    camera: studioCamera(),
    environment: reflections.texture,
    uploaded: new WeakMap<Texture, number>(),
    queue,
  };
}

function drawFirst(studio: Studio): void {
  const { renderer, scene, camera, firstDraws } = studio;
  framed(renderer, THUMBNAIL.size, THUMBNAIL.size);
  renderer.setRenderTarget(null);
  withZoneBounceSuspended((): void => void firstDraws.draw(scene, camera));
}

export function createThumbnailStudio(library: CharacterLibrary, skinTint: string, timers: Timers, pacer: FramePacer = browserPacer()): ThumbnailStudio {
  const reader: PictureReader<HTMLCanvasElement> = createPictureReader({ launch: launchPictureWorker, snap: snapCanvas, timers });
  let studio: Studio | null = null;
  let line: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next: Promise<T> = line.then(work);
    line = next.catch((): null => null);
    return next;
  };
  const opened = async (): Promise<Studio> => {
    studio ??= await openStudio(pacer);
    return studio;
  };
  const shotFor = (frame: string, picture: Picture, made: Made, keepsakes: Keepsake[]): Shot | null => {
    const { source } = picture;
    let shot: Shot | null = null;
    switch (source.kind) {
      case 'held': {
        const attachment: LoadedAttachment | undefined = library.attachments.get(source.attachment);
        if (attachment !== undefined) shot = { name: picture.key, posed: pose(attachment.template, attachment.def.view), frame: boundsOf };
        break;
      }
      case 'worn': {
        const wearable: LoadedWearable | undefined = library.wearables.get(wearKey(frame, source.piece));
        if (wearable !== undefined) shot = { name: picture.key, posed: dressed(wearable, skinTint, made), frame: framing(wearable) };
        break;
      }
      case 'book': {
        const keepsake: Keepsake = createKeepsake();
        keepsakes.push(keepsake);
        shot = { name: picture.key, posed: bookPose(keepsake), frame: boundsOf };
        break;
      }
      case 'keepsake': {
        const build: (() => Keepsake) | undefined = KEEPSAKE_MODELS.get(source.model);
        if (build === undefined) break;
        const keepsake: Keepsake = build();
        keepsakes.push(keepsake);
        shot = { name: picture.key, posed: keepsake.group, frame: boundsOf };
        break;
      }
      case 'none':
        break;
    }
    return shot;
  };
  const preview = async (build: StudioBuilder): Promise<StudioPreview> => {
    const open: Studio = await opened();
    const stage: Scene = litScene(open.environment);
    const camera: OrthographicCamera = studioCamera();
    const figure: StudioFigure = build(stage, camera);
    try {
      await open.renderer.compileAsync(stage, camera).catch((): Object3D => stage);
      holdPrograms(open.renderer);
      await uploadPaced(studioUploader(open.renderer), texturesOf(stage), open.uploaded, studioPacer(pacer, open.queue), STUDIO_UPLOADS.bytesPerFrame);
    } catch (error) {
      figure.dispose();
      throw error;
    }
    let gone: boolean = false;
    return {
      draw(dt: number, target: HTMLCanvasElement, width: number, height: number): boolean {
        if (gone) return false;
        const { renderer } = open;
        nextPoseTick();
        figure.step(dt);
        const region: Region = framed(renderer, width, height);
        withoutMoonEdge((): void => withZoneBounceSuspended((): void => renderer.render(stage, camera)));
        return copyRegion(renderer.domElement, region, target);
      },
      dispose(): void {
        if (gone) return;
        gone = true;
        figure.dispose();
      },
    };
  };
  const mount = async (rig: LoadedRig, look: Look, colours: PortraitLook): Promise<Turntable> => {
    const portrait: StudioPreview = await preview((stage: Scene, camera: OrthographicCamera): StudioFigure => {
      const made: RigInstance = instantiateRig(rig, library, { tint: colours.tint, glow: colours.glow, ghost: null, feather: false });
      made.setWear(look.wearables, look.hidden);
      made.setGear(look.held);
      made.mixer.clipAction(standingIdle(made)).play();
      made.mixer.update(0);
      const spin: Group = new Group();
      spin.add(made.root);
      stage.add(spin);
      spin.updateMatrixWorld(true);
      const bounds: Box3 = new Box3().setFromObject(made.root, true);
      made.root.position.sub(bounds.getCenter(new Vector3()));
      const size: Vector3 = bounds.getSize(new Vector3());
      fit(camera, new Vector3(turnWidth(size), size.y, size.z), PORTRAIT.width, PORTRAIT.height, PORTRAIT.padding);
      return {
        step(angle: number): void {
          spin.rotation.y = PORTRAIT.facing + angle;
        },
        dispose(): void {
          spin.removeFromParent();
          made.dispose();
        },
      };
    });
    return {
      draw: (angle: number, target: HTMLCanvasElement): boolean => portrait.draw(angle, target, PORTRAIT.width, PORTRAIT.height),
      dispose: (): void => portrait.dispose(),
    };
  };
  const learn = async (frame: string, picture: Picture): Promise<void> => {
    const made: Made = { materials: [], geometries: [] };
    const keepsakes: Keepsake[] = [];
    const shot: Shot | null = shotFor(frame, picture, made, keepsakes);
    const letGo = (): void => discard(made, keepsakes);
    if (shot === null) {
      letGo();
      return;
    }
    const { renderer, scene, camera, firstDraws } = await opened();
    scene.add(shot.posed);
    renderer.compile(scene, camera);
    holdPrograms(renderer);
    shot.posed.removeFromParent();
    firstDraws.note(shot.posed, letGo);
  };
  const paint = async (frame: string, pictures: readonly Picture[]): Promise<ItemThumbnails> => {
    const images: Map<string, string> = new Map<string, string>();
    if (pictures.length === 0) return images;
    const { renderer, scene, camera, uploaded, queue } = await opened();
    const made: Made = { materials: [], geometries: [] };
    const keepsakes: Keepsake[] = [];
    const shots: Shot[] = [];
    for (const picture of pictures) {
      const shot: Shot | null = shotFor(frame, picture, made, keepsakes);
      if (shot !== null) shots.push(shot);
    }

    for (const shot of shots) scene.add(shot.posed);
    await renderer.compileAsync(scene, camera).catch((): Object3D => scene);
    holdPrograms(renderer);
    const textures: Texture[] = texturesOf(scene);
    for (const shot of shots) shot.posed.removeFromParent();
    await uploadPaced(studioUploader(renderer), textures, uploaded, studioPacer(pacer, queue), STUDIO_UPLOADS.bytesPerFrame);

    await oneAtATime(shots, timers, THUMBNAIL.gapMs, async (shot: Shot): Promise<void> => {
      const { posed } = shot;
      scene.add(posed);
      const bounds: Box3 = shot.frame(posed);
      posed.position.sub(bounds.getCenter(new Vector3()));
      const size: Vector3 = bounds.getSize(new Vector3());
      const half: number = (Math.max(size.x, size.y) / 2) * (1 + THUMBNAIL.padding);
      camera.left = -half;
      camera.right = half;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      const draw = (): Region => {
        const region: Region = framed(renderer, THUMBNAIL.size, THUMBNAIL.size);
        renderer.setRenderTarget(null);
        withoutMoonEdge((): void => withZoneBounceSuspended((): void => renderer.render(scene, camera)));
        return region;
      };
      let png: Blob | null = await reader.read(renderer.domElement, draw());
      if (png === null) {
        draw();
        png = await readHere(renderer, THUMBNAIL.size, THUMBNAIL.size, pacer);
      }
      posed.removeFromParent();
      if (png !== null) images.set(shot.name, URL.createObjectURL(png));
    });
    discard(made, keepsakes);
    return images;
  };
  return {
    paint(frame: string, pictures: readonly Picture[]): Promise<ItemThumbnails> {
      return inTurn((): Promise<ItemThumbnails> => paint(frame, pictures));
    },
    turntable(rig: LoadedRig, look: Look, colours: PortraitLook): Promise<Turntable> {
      return inTurn((): Promise<Turntable> => mount(rig, look, colours));
    },
    preview(build: StudioBuilder): Promise<StudioPreview> {
      return inTurn((): Promise<StudioPreview> => preview(build));
    },
    learn(frame: string, picture: Picture): Promise<void> {
      return inTurn((): Promise<void> => learn(frame, picture));
    },
    prime(): number {
      const primed: number = primeReady(studio?.renderer ?? null);
      if (studio !== null) drawFirst(studio);
      return primed;
    },
  };
}
