import type { LoadedModel } from './loaded-model.ts';
import type { ParticleSystem } from './particles.ts';
import type { Camera, IUniform, Material, Object3D, Scene, Texture } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, Group, Mesh, MeshStandardMaterial, PointLight, ShaderMaterial, SphereGeometry, Vector2 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ChestRules, MomentChest, MomentDef, MomentEcho, MomentProp } from '../../sim/content/moment-types.ts';
import type { Content, PropDef, SurfaceDef } from '../../sim/content/types.ts';
import { distance } from '../../sim/math.ts';
import { momentFade } from '../../sim/world/moments.ts';
import type { TransitWalker } from '../../sim/world/moment-transit.ts';
import { walkerOf } from '../../sim/world/moment-transit.ts';
import type { MomentFigure, MomentState, World, WorldEvent } from '../../sim/world/types.ts';
import type { QualityTier } from '../mobile/quality.ts';
import type { CharacterLibrary, Dresser } from './character-loader.ts';
import { loadKeptModel } from './character-loader.ts';
import type { ChestView } from './moment-chest.ts';
import { buildChest, disposeChest, stepChest } from './moment-chest.ts';
import { setOffView } from './actor-guard.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms, createRigGlow, makeGhost, RIM_EDGE, rimEdge } from './ghost-material.ts';
import type { RigGlow } from './ghost-material.ts';
import { DOME_FRAGMENT, DOME_VERTEX, FLOOR_FRAGMENT, FLOOR_VERTEX } from './moment-shaders.ts';
import type { Press } from './membrane.ts';
import { MEMBRANE, pressAngle, pressTarget, SLACK, stepPress } from './membrane.ts';
import type { PropLook } from './prop-surface.ts';
import { beneathLook, lookOf } from './prop-surface.ts';
import { surfaceMaterial } from './surfaces.ts';
import type { Sight } from './sight.ts';
import { SEES_ALL } from './sight.ts';
import type { FramePacer } from './paced-work.ts';
import { browserPacer, PACED_WORK, stepPaced, workPaced } from './paced-work.ts';
import { joinWaiting } from './joined-body.ts';
import { createMomentFigures, MOMENT_FIGURES, STILL, strideFigure } from './moment-figures.ts';
import type { FigureView, MomentFigures } from './moment-figures.ts';
import type { MomentCompiler, WarmTarget } from './moment-warm.ts';
import { figureTextures, warmRootsInTurn } from './moment-warm.ts';
import { uploadPaced } from './warm-up.ts';

export const MOMENT_VIEW = {
  domeSegments: 40,
  domeRings: 14,
  phoneDomeSegments: 20,
  phoneDomeRings: 8,
  floorSegments: 48,
  floorLift: 0.04,
  groundLift: 0.02,
  groundSegments: 40,
  phoneGroundSegments: 20,
  groundRings: 12,
  groundCrumble: 0.55,
  stillMix: 0.45,
  stillGroundMix: 0.72,
  groundOffset: -2,
  lensWhite: 0.75,
  domeAlpha: 0.07,
  floorAlpha: 0.22,
  shell: 0.3,
  phoneShell: 0.16,
  phoneEdge: 0.7,
  clearFrom: 0.5,
  clearTo: 2.2,
  insideRate: 6,
  shimmerSpeed: 1.3,
  appearRate: 5.5,
  wakeRate: 3,
  turnFade: 0.35,
  ...MOMENT_FIGURES,
  echoRim: 0.25,
  echoRimAwake: 0.2,
  echoOpacity: 0.62,
  awakeOpacity: 0.8,
  lightHeight: 3.2,
  lightReach: 1.8,
  dormantLight: 14,
  awakeLight: 30,
  lightDecay: 1.4,
  desktopLights: 4,
  phoneLights: 0,
  flashPower: 0.55,
  brightFlash: 0.8,
  strikeTrauma: 0.22,
  arrived: 0.99,
  sightHeight: 1,
  markAlpha: 0.2,
  markPulse: 9,
} as const;

const WHITE: Color = new Color(0xffffff);
const STILL_GROUND: Color = new Color(0x3a3d47);
const MARK: Color = new Color(0xb8d2ff);


interface SurfaceUniforms {
  readonly [name: string]: IUniform<Color | Vector2 | number>;
  readonly uTint: IUniform<Color>;
  readonly uStrength: IUniform<number>;
  readonly uTime: IUniform<number>;
  readonly uMark: IUniform<number>;
  readonly uPress: IUniform<number>;
  readonly uAngle: IUniform<number>;
  readonly uPressGlow: IUniform<number>;
  readonly uPressWidth: IUniform<number>;
  readonly uRadius: IUniform<number>;
  readonly uShell: IUniform<number>;
  readonly uHero: IUniform<Vector2>;
  readonly uInside: IUniform<number>;
  readonly uClearFrom: IUniform<number>;
  readonly uClearTo: IUniform<number>;
}

function surfaceUniforms(tint: Color): SurfaceUniforms {
  return { uTint: { value: tint.clone() }, uStrength: { value: 0 }, uTime: { value: 0 }, uMark: { value: 0 }, uPress: { value: 0 }, uAngle: { value: 0 }, uPressGlow: { value: MEMBRANE.glow }, uPressWidth: { value: MEMBRANE.width }, uRadius: { value: 1 }, uShell: { value: MOMENT_VIEW.shell }, uHero: { value: new Vector2() }, uInside: { value: 0 }, uClearFrom: { value: MOMENT_VIEW.clearFrom }, uClearTo: { value: MOMENT_VIEW.clearTo } };
}

function glowMaterial(vertex: string, fragment: string, uniforms: SurfaceUniforms): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending });
}

export function stillColor(part: 'props' | 'ground'): Color {
  return part === 'ground' ? STILL_GROUND : STILL;
}

export function stillMix(part: 'props' | 'ground', awake: number): number {
  return (part === 'ground' ? MOMENT_VIEW.stillGroundMix : MOMENT_VIEW.stillMix) * (1 - awake);
}

interface MomentEntry {
  readonly group: Group;
  readonly dome: Mesh<BufferGeometry, ShaderMaterial>;
  readonly floor: Mesh<BufferGeometry, ShaderMaterial>;
  readonly ground: Mesh<BufferGeometry, MeshStandardMaterial> | null;
  readonly domeUniforms: SurfaceUniforms;
  readonly floorUniforms: SurfaceUniforms;
  readonly props: Group;
  readonly propGhost: GhostUniforms;
  readonly groundGhost: GhostUniforms;
  readonly propMaterials: MeshStandardMaterial[];
  readonly figures: FigureView[];
  readonly seed: number;
  readonly lens: Color;
  readonly glow: Color;
  light: PointLight | null;
  chest: ChestView | null;
  shown: number;
  awake: number;
  press: Press;
}

interface KeptMoment {
  readonly entry: MomentEntry;
  readonly moment: MomentState;
}

interface KeptFigure extends KeptMoment {
  readonly figure: MomentFigure;
}

export interface MomentViewDeps {
  readonly scene: Scene;
  readonly loader: GLTFLoader;
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly dresser: Dresser;
  readonly tier: QualityTier;
  readonly particles: ParticleSystem;
  readonly sight?: Sight;
  readonly flash: (power: number) => void;
  readonly trauma: (amount: number) => void;
}

export interface MomentView {
  handle(events: readonly WorldEvent[]): void;
  update(dt: number, world: World): void;
  prepare(renderer: MomentCompiler, camera: Camera, builds?: boolean): Promise<void>;
  warm(renderer: MomentCompiler, camera: Camera): Promise<void>;
  dressAhead(renderer: MomentCompiler, camera: Camera): Promise<void>;
  standIns(): readonly Object3D[];
  showWarm(x: number, z: number): () => void;
  clear(): void;
}

function easeToward(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function hashOf(text: string): number {
  let hash: number = 0;
  for (let index: number = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) % 100_003;
  return hash;
}

function grain(value: number): number {
  const wave: number = Math.sin(value * 12.9898) * 43_758.5453;
  return wave - Math.floor(wave);
}

function groundAlpha(reach: number, angle: number, seed: number, vertex: number): number {
  const edge: number = rimEdge(angle, seed);
  const inside: number = Math.min(1, Math.max(0, (edge - reach) / RIM_EDGE.fade));
  if (inside >= 1) return 1;
  return inside * (1 - MOMENT_VIEW.groundCrumble * grain(vertex + seed));
}

function groundGeometry(radius: number, segments: number, seed: number): BufferGeometry {
  const positions: number[] = [0, 0, 0];
  const uvs: number[] = [0, 0];
  const colours: number[] = [1, 1, 1, 1];
  const index: number[] = [];
  for (let ring: number = 1; ring <= MOMENT_VIEW.groundRings; ring += 1) {
    const reach: number = Math.sqrt(ring / MOMENT_VIEW.groundRings);
    for (let step: number = 0; step < segments; step += 1) {
      const angle: number = (step / segments) * Math.PI * 2;
      const alpha: number = groundAlpha(reach, angle, seed, ring * segments + step);
      const x: number = Math.cos(angle) * reach * radius;
      const z: number = Math.sin(angle) * reach * radius;
      positions.push(x, 0, z);
      uvs.push(x, -z);
      colours.push(1, 1, 1, alpha);
    }
  }
  const at = (ring: number, step: number): number => (ring === 0 ? 0 : 1 + (ring - 1) * segments + (step % segments));
  for (let step: number = 0; step < segments; step += 1) index.push(0, at(1, step + 1), at(1, step));
  for (let ring: number = 1; ring < MOMENT_VIEW.groundRings; ring += 1) {
    for (let step: number = 0; step < segments; step += 1) {
      index.push(at(ring, step), at(ring, step + 1), at(ring + 1, step), at(ring, step + 1), at(ring + 1, step + 1), at(ring + 1, step));
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function groundMaterial(def: SurfaceDef): MeshStandardMaterial {
  const base: MeshStandardMaterial = surfaceMaterial(def, 'solid');
  return new MeshStandardMaterial({
    color: base.color,
    map: base.map,
    normalMap: base.normalMap,
    normalScale: base.normalScale,
    roughness: base.roughness,
    metalness: 0,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: MOMENT_VIEW.groundOffset,
    polygonOffsetUnits: MOMENT_VIEW.groundOffset,
  });
}

export function createMomentView(deps: MomentViewDeps, pacer: FramePacer = browserPacer()): MomentView {
  const { scene, content, library } = deps;
  const sight: Sight = deps.sight ?? SEES_ALL;
  const phone: boolean = deps.tier.name === 'mobile';
  const domeGeometry: SphereGeometry = new SphereGeometry(1, phone ? MOMENT_VIEW.phoneDomeSegments : MOMENT_VIEW.domeSegments, phone ? MOMENT_VIEW.phoneDomeRings : MOMENT_VIEW.domeRings, 0, Math.PI * 2, 0, Math.PI / 2);
  const floorGeometry: CircleGeometry = new CircleGeometry(1, MOMENT_VIEW.floorSegments);
  const entries: Map<number, MomentEntry> = new Map<number, MomentEntry>();
  let kept: KeptMoment[] = [];
  let warmed: WarmTarget | null = null;
  let warmedLoads: number = 0;
  const figures: MomentFigures = createMomentFigures({ content, library, feather: deps.tier.msaaSamples > 0 });
  const loadedCount = (): number => library.rigs.size + library.wearables.size + library.attachments.size;
  let warmedFigures: number = 0;
  let warming: Promise<void> | null = null;
  const uploaded: WeakMap<Texture, number> = new WeakMap<Texture, number>();
  const models: Map<string, LoadedModel> = new Map<string, LoadedModel>();
  const lights: PointLight[] = [];
  const zeroFlash: RigGlow = createRigGlow();
  const grounds: Map<string, BufferGeometry> = new Map<string, BufferGeometry>();
  const groundOf = (def: MomentDef): BufferGeometry => {
    const known: BufferGeometry | undefined = grounds.get(def.id);
    if (known !== undefined) return known;
    const made: BufferGeometry = groundGeometry(def.radius, phone ? MOMENT_VIEW.phoneGroundSegments : MOMENT_VIEW.groundSegments, hashOf(def.id));
    grounds.set(def.id, made);
    return made;
  };
  let clock: number = 0;
  for (let index: number = 0; index < (phone ? MOMENT_VIEW.phoneLights : MOMENT_VIEW.desktopLights); index += 1) {
    const light: PointLight = new PointLight(0xffffff, 0, 1, MOMENT_VIEW.lightDecay);
    light.visible = true;
    lights.push(light);
    scene.add(light);
  }
  const freeLights: PointLight[] = [...lights];

  const loadProps = async (defs: Iterable<MomentDef>): Promise<void> => {
    const wanted: Set<string> = new Set<string>();
    for (const def of defs) for (const placed of def.props) {
      const prop: PropDef | undefined = content.props.get(placed.prop);
      if (prop !== undefined && !models.has(prop.model)) wanted.add(prop.model);
    }
    const box: PropDef | undefined = content.props.get(content.moments.chest.prop);
    if (box !== undefined && !models.has(box.model)) wanted.add(box.model);
    await Promise.all([...wanted].map(async (model: string): Promise<void> => {
      const gltf: LoadedModel | null = await loadKeptModel(deps.loader, model).catch((): null => null);
      if (gltf !== null) models.set(model, gltf);
    }));
  };

  const placeProp = (entry: MomentEntry, placed: MomentProp): void => {
    const prop: PropDef | undefined = content.props.get(placed.prop);
    const gltf: LoadedModel | undefined = prop === undefined ? undefined : models.get(prop.model);
    if (prop === undefined || gltf === undefined) return;
    const object: Object3D = gltf.scene.clone(true);
    object.position.set(placed.x, 0, placed.z);
    object.rotation.y = (placed.rotationDegrees * Math.PI) / 180;
    object.scale.setScalar(prop.scale);
    object.traverse((child: Object3D): void => {
      if (!(child instanceof Mesh)) return;
      const source: unknown = child.material;
      if (!(source instanceof MeshStandardMaterial)) return;
      const dressedMaterial: Material = deps.dresser(prop.surfaces, source);
      const look: PropLook | undefined = dressedMaterial instanceof MeshStandardMaterial ? lookOf(dressedMaterial) : undefined;
      const material: MeshStandardMaterial = dressedMaterial instanceof MeshStandardMaterial ? dressedMaterial.clone() : source.clone();
      makeGhost(material, zeroFlash, entry.propGhost);
      if (look !== undefined) beneathLook(material, look);
      entry.propMaterials.push(material);
      child.material = material;
      child.castShadow = false;
      child.receiveShadow = true;
    });
    entry.props.add(object);
  };

  const chestOf = (entry: MomentEntry, chest: MomentChest): ChestView | null => {
    const rules: ChestRules = content.moments.chest;
    const prop: PropDef | undefined = content.props.get(rules.prop);
    const model: LoadedModel | undefined = prop === undefined ? undefined : models.get(prop.model);
    if (prop === undefined || model === undefined) return null;
    return buildChest({ prop, model, dresser: deps.dresser, flash: zeroFlash }, entry.group, chest);
  };

  const dressChest = (entry: MomentEntry, moment: MomentState, fade: number, dt: number): void => {
    const chest: MomentChest | null = moment.def.chest;
    if (entry.chest === null && moment.chest !== 'none' && chest !== null) entry.chest = chestOf(entry, chest);
    if (entry.chest !== null) stepChest(entry.chest, { state: moment.chest, fade, clock }, dt);
  };

  const build = (moment: MomentState): MomentEntry => {
    const tint: Color = new Color(moment.def.tint);
    const lens: Color = tint.clone().lerp(WHITE, MOMENT_VIEW.lensWhite);
    const domeUniforms: SurfaceUniforms = surfaceUniforms(lens);
    const floorUniforms: SurfaceUniforms = surfaceUniforms(tint);
    const dome: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(domeGeometry, glowMaterial(DOME_VERTEX, DOME_FRAGMENT, domeUniforms));
    const floor: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(floorGeometry, glowMaterial(FLOOR_VERTEX, FLOOR_FRAGMENT, floorUniforms));
    dome.renderOrder = 6;
    floor.renderOrder = 3;
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = MOMENT_VIEW.floorLift;
    dome.scale.setScalar(moment.def.radius);
    floor.scale.setScalar(moment.def.radius);
    dome.frustumCulled = false;
    dome.visible = !phone;
    const group: Group = new Group();
    group.position.set(moment.pos.x, 0, moment.pos.z);
    const props: Group = new Group();
    const propGhost: GhostUniforms = createGhostUniforms(stillColor('props'), 0);
    propGhost.rim.value = 0;
    const groundGhost: GhostUniforms = createGhostUniforms(stillColor('ground'), 0);
    groundGhost.rim.value = 0;
    const surface: SurfaceDef | undefined = content.surfaces.get(moment.def.ground);
    const ground: Mesh<BufferGeometry, MeshStandardMaterial> | null = surface === undefined ? null : new Mesh(groundOf(moment.def), groundMaterial(surface));
    if (ground !== null) {
      makeGhost(ground.material, zeroFlash, groundGhost);
      ground.material.depthWrite = false;
      ground.position.y = MOMENT_VIEW.groundLift;
      ground.renderOrder = 2;
      ground.receiveShadow = true;
      group.add(ground);
    }
    group.add(floor, props, dome);
    const entry: MomentEntry = { group, dome, floor, ground, domeUniforms, floorUniforms, props, propGhost, groundGhost, propMaterials: [], figures: [], seed: hashOf(moment.def.id), lens, glow: new Color(moment.def.light), light: null, chest: null, shown: 0, awake: 0, press: SLACK };
    scene.add(group);
    return entry;
  };

  const dressProps = (entry: MomentEntry, moment: MomentState): void => {
    const missing: boolean = moment.def.props.some((placed: MomentProp): boolean => {
      const prop: PropDef | undefined = content.props.get(placed.prop);
      return prop !== undefined && !models.has(prop.model);
    });
    if (!missing) {
      for (const placed of moment.def.props) placeProp(entry, placed);
      return;
    }
    const placeAll = async (): Promise<void> => {
      await loadProps([moment.def]);
      if (entries.get(moment.id) === entry) for (const placed of moment.def.props) placeProp(entry, placed);
    };
    placeAll().catch((): void => undefined);
  };

  const undressed = (entry: MomentEntry, moment: MomentState): MomentFigure[] =>
    moment.figures.filter((figure: MomentFigure): boolean => !figure.turned && !entry.figures.some((view: FigureView): boolean => view.echo === figure.echo));

  const dressFigure = (entry: MomentEntry, moment: MomentState, figure: MomentFigure): FigureView | null => {
    const echo: MomentEcho | undefined = moment.def.echoes[figure.echo];
    const view: FigureView | null = echo === undefined ? null : figures.make(entry.seed, entry.group, figure, echo);
    if (view !== null) entry.figures.push(view);
    return view;
  };

  const dressFigures = (entry: MomentEntry, moment: MomentState): void => {
    for (const figure of undressed(entry, moment)) dressFigure(entry, moment, figure);
  };

  const dispose = (entry: MomentEntry): void => {
    for (const figure of entry.figures) figure.rig.dispose();
    for (const material of entry.propMaterials) material.dispose();
    if (entry.chest !== null) disposeChest(entry.chest);
    entry.dome.material.dispose();
    entry.floor.material.dispose();
    entry.ground?.material.dispose();
    if (entry.light !== null) {
      entry.light.intensity = 0;
      freeLights.push(entry.light);
    }
    entry.group.removeFromParent();
  };

  const strike = (moment: MomentState): void => {
    deps.flash(moment.def.bright ? MOMENT_VIEW.brightFlash : MOMENT_VIEW.flashPower);
    deps.trauma(MOMENT_VIEW.strikeTrauma);
  };

  const stepEntry = (entry: MomentEntry, moment: MomentState, world: World, dt: number): void => {
    const marking: boolean = moment.phase === 'mark';
    const fade: number = momentFade(world, moment);
    entry.shown = easeToward(entry.shown, marking ? 0 : 1, MOMENT_VIEW.appearRate, dt);
    entry.awake = easeToward(entry.awake, moment.phase === 'awake' ? 1 : 0, MOMENT_VIEW.wakeRate, dt);
    const reach: number = distance(world.player.pos, moment.pos);
    entry.press = stepPress(entry.press, moment.phase === 'awake' && world.player.alive ? pressTarget(reach, moment.def.radius) : 0, dt);
    const angle: number = pressAngle(world.player.pos, moment.pos);
    entry.domeUniforms.uPress.value = entry.press.level;
    entry.domeUniforms.uAngle.value = angle;
    entry.floorUniforms.uPress.value = entry.press.level;
    entry.floorUniforms.uAngle.value = angle;
    const strength: number = entry.shown * (1 - fade);
    entry.domeUniforms.uStrength.value = MOMENT_VIEW.domeAlpha * strength * (1 + entry.awake * 0.5);
    entry.floorUniforms.uStrength.value = MOMENT_VIEW.floorAlpha * strength * (1 + entry.awake * 0.4) * (phone ? MOMENT_VIEW.phoneEdge : 1);
    entry.floorUniforms.uRadius.value = moment.def.radius;
    entry.floorUniforms.uShell.value = phone ? MOMENT_VIEW.phoneShell : MOMENT_VIEW.shell;
    entry.floorUniforms.uHero.value.set((world.player.pos.x - moment.pos.x) / moment.def.radius, -(world.player.pos.z - moment.pos.z) / moment.def.radius);
    entry.floorUniforms.uInside.value = easeToward(entry.floorUniforms.uInside.value, reach < moment.def.radius ? 1 : 0, MOMENT_VIEW.insideRate, dt);
    entry.floorUniforms.uMark.value = marking ? MOMENT_VIEW.markAlpha * (0.6 + 0.4 * Math.sin(clock * MOMENT_VIEW.markPulse)) : 0;
    entry.floorUniforms.uTint.value.copy(marking ? MARK : entry.lens);
    entry.domeUniforms.uTime.value = clock * MOMENT_VIEW.shimmerSpeed;
    entry.floorUniforms.uTime.value = clock * MOMENT_VIEW.shimmerSpeed;
    entry.dome.scale.setScalar(moment.def.radius * (0.6 + 0.4 * entry.shown));
    entry.propGhost.dissolve.value = marking ? 1 : Math.max(1 - entry.shown, fade);
    entry.propGhost.mix.value = stillMix('props', entry.awake);
    entry.groundGhost.dissolve.value = entry.propGhost.dissolve.value;
    entry.groundGhost.mix.value = stillMix('ground', entry.awake);
    entry.group.position.set(moment.pos.x, 0, moment.pos.z);
    dressChest(entry, moment, fade, dt);
    if (entry.light === null && !marking) entry.light = freeLights.pop() ?? null;
    if (entry.light !== null) {
      entry.light.color.copy(entry.glow);
      entry.light.position.set(moment.pos.x, MOMENT_VIEW.lightHeight, moment.pos.z);
      entry.light.distance = moment.def.radius * MOMENT_VIEW.lightReach;
      entry.light.intensity = (MOMENT_VIEW.dormantLight + (MOMENT_VIEW.awakeLight - MOMENT_VIEW.dormantLight) * entry.awake) * strength;
    }
    const inView: boolean = entry.shown < MOMENT_VIEW.arrived || sight.sees(moment.pos.x, MOMENT_VIEW.sightHeight, moment.pos.z, moment.def.radius);
    entry.group.visible = inView;
    for (const view of entry.figures) {
      const indexed: MomentFigure | undefined = moment.figures[view.echo];
      const figure: MomentFigure | undefined = indexed?.echo === view.echo ? indexed : moment.figures.find((candidate: MomentFigure): boolean => candidate.echo === view.echo);
      const walker: TransitWalker | null = walkerOf(moment.transit, view.echo);
      const gone: boolean = figure?.turned === true;
      view.shown = gone ? Math.max(0, view.shown - dt / MOMENT_VIEW.turnFade) : easeToward(view.shown, marking ? 0 : 1, MOMENT_VIEW.appearRate, dt);
      if (phone && gone && view.shown === 0 && walker === null) {
        setOffView(view.rig.root, true);
        continue;
      }
      if (walker === null) {
        view.action.timeScale = moment.phase === 'awake' ? 1 : 0;
        if (view.action.timeScale !== 0) view.rig.mixer.update(dt);
      } else {
        strideFigure(view, walker, dt);
      }
      view.rig.setOpacity((MOMENT_VIEW.echoOpacity + (MOMENT_VIEW.awakeOpacity - MOMENT_VIEW.echoOpacity) * entry.awake) * view.shown * (1 - fade * 0.5));
      view.ghost.dissolve.value = Math.max(fade, 1 - view.shown);
      view.ghost.mix.value = MOMENT_VIEW.echoMix + MOMENT_VIEW.stillMix * (1 - entry.awake);
      view.ghost.rim.value = MOMENT_VIEW.echoRim + entry.awake * MOMENT_VIEW.echoRimAwake;
      view.ghost.bound.value.set(moment.pos.x, moment.pos.z, moment.def.radius);
      const seen: boolean = inView && view.shown > 0 && (walker === null || walker.walking);
      setOffView(view.rig.root, !seen);
      if (seen) view.rig.stepWear(dt);
      if (walker !== null) {
        view.rig.root.position.set(walker.pos.x, 0, walker.pos.z);
        view.rig.root.rotation.y = walker.heading;
      } else if (figure !== undefined) {
        view.rig.root.position.set(figure.pos.x - moment.pos.x, 0, figure.pos.z - moment.pos.z);
      }
    }
  };

  const clear = (): void => {
    for (const entry of entries.values()) dispose(entry);
    entries.clear();
  };

  const joinFigures = (): Promise<void> => stepPaced(joinWaiting(), pacer, PACED_WORK.frameBudgetMs, (): boolean => true);

  const dressKept = async (renderer: MomentCompiler, camera: Camera, builds: boolean): Promise<void> => {
    const added: Object3D[] = [];
    const missing: readonly KeptFigure[] = kept.flatMap(({ entry, moment }: KeptMoment): KeptFigure[] => undressed(entry, moment).map((figure: MomentFigure): KeptFigure => ({ entry, moment, figure })));
    const dressNew = ({ entry, moment, figure }: KeptFigure): void => {
      const view: FigureView | null = dressFigure(entry, moment, figure);
      if (view === null) return;
      view.rig.setOpacity(1);
      added.push(view.rig.root);
    };
    await workPaced(missing, dressNew, pacer, PACED_WORK.frameBudgetMs);
    if (added.length === 0) return;
    await joinFigures();
    if (builds) await warmRootsInTurn(renderer, added, camera, scene, uploaded, pacer);
    else await uploadPaced(renderer, figureTextures(added), uploaded, pacer);
  };

  const ready = (renderer: MomentCompiler, camera: Camera, builds: boolean): Promise<void> => {
    if (warming !== null) return warming;
    if (kept.length > 0 && warmed?.renderer === renderer && warmed.camera === camera && warmedLoads === loadedCount()) return Promise.resolve();
    warming = view
      .prepare(renderer, camera, builds)
      .catch((): void => undefined)
      .finally((): void => {
        warming = null;
      });
    return warming;
  };

  const view: MomentView = {
    handle(events: readonly WorldEvent[]): void {
      for (const event of events) {
        if (event.type === 'moment_strike') strike(event.moment);
        if (event.type === 'zone_changed') clear();
      }
    },
    update(dt: number, world: World): void {
      if ((world.zone.moments !== null || world.moments.length > 0) && warmed !== null && warming === null && loadedCount() !== warmedLoads) {
        if (figures.readyCount() === warmedFigures) warmedLoads = loadedCount();
        else void view.warm(warmed.renderer, warmed.camera);
      }
      clock += dt;
      if (world.moments.length > 0) sight.refresh();
      const live: Set<number> = new Set<number>();
      for (const moment of world.moments) {
        live.add(moment.id);
        let entry: MomentEntry | undefined = entries.get(moment.id);
        if (entry === undefined) {
          entry = build(moment);
          entries.set(moment.id, entry);
          dressProps(entry, moment);
        }
        if (moment.phase !== 'fading' && entry.figures.length < moment.figures.length) dressFigures(entry, moment);
        stepEntry(entry, moment, world, dt);
      }
      for (const [id, entry] of entries) {
        if (live.has(id)) continue;
        dispose(entry);
        entries.delete(id);
      }
    },
    async prepare(renderer: MomentCompiler, camera: Camera, builds: boolean = true): Promise<void> {
      warmed = { renderer, camera };
      warmedLoads = loadedCount();
      warmedFigures = figures.readyCount();
      if (kept.length > 0) return dressKept(renderer, camera, builds);
      await loadProps(content.moments.defs.values());
      const warm: KeptMoment[] = [];
      const holder: Group = new Group();
      await workPaced(
        [...content.moments.defs.values()],
        (def: MomentDef): void => {
          const moment: MomentState = { id: -1, def, combat: false, level: 1, pos: { x: 0, z: 0 }, phase: 'dormant', timeLeft: 1, phaseTime: 0, armed: false, away: 0, entered: false, strayed: null, bounty: 0, full: 0, reduced: null, blocks: null, outcome: null, chest: 'none', figures: def.echoes.map((echo: MomentEcho, index: number): MomentFigure => ({ echo: index, pos: { x: echo.x, z: echo.z }, facing: 0, turned: false, monsterId: null })), transit: null };
          const entry: MomentEntry = build(moment);
          holder.add(entry.group);
          for (const placed of def.props) placeProp(entry, placed);
          if (def.chest !== null) entry.chest = chestOf(entry, def.chest);
          dressFigures(entry, moment);
          for (const figure of entry.figures) figure.rig.setOpacity(1);
          warm.push({ entry, moment });
        },
        pacer,
        PACED_WORK.frameBudgetMs,
      );
      await joinFigures();
      await warmRootsInTurn(renderer, [holder], camera, scene, uploaded, pacer);
      for (const { entry } of warm) entry.group.visible = false;
      kept = warm;
    },
    warm: (renderer: MomentCompiler, camera: Camera): Promise<void> => ready(renderer, camera, true),
    dressAhead: (renderer: MomentCompiler, camera: Camera): Promise<void> => ready(renderer, camera, false),
    standIns: (): readonly Object3D[] => kept.map(({ entry }: KeptMoment): Object3D => entry.group),
    showWarm(x: number, z: number): () => void {
      const shown: Object3D[] = kept.map(({ entry }: KeptMoment): Object3D => entry.group);
      const before: { readonly object: Object3D; readonly x: number; readonly z: number }[] = shown.map((object: Object3D): { readonly object: Object3D; readonly x: number; readonly z: number } => ({ object, x: object.position.x, z: object.position.z }));
      for (const object of shown) {
        object.position.x = x;
        object.position.z = z;
        object.visible = true;
        scene.add(object);
      }
      return (): void => {
        for (const entry of before) {
          entry.object.position.x = entry.x;
          entry.object.position.z = entry.z;
          entry.object.visible = false;
          entry.object.removeFromParent();
        }
      };
    },
    clear,
  };
  return view;
}
