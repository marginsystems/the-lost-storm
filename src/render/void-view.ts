import type { Camera, IUniform, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { BufferAttribute, BufferGeometry, Color, DataTexture, Group, LinearFilter, Mesh, NoBlending, PlaneGeometry, Points, RedFormat, RepeatWrapping, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4 } from 'three';
import type { ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import { allHold } from '../../sim/world/conditions.ts';
import type { Vec2 } from '../../sim/math.ts';
import { wakeStage } from '../../sim/world/wake.ts';
import type { GroundItem, World } from '../../sim/world/types.ts';
import type { QualityName } from '../mobile/quality.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import type { Eddy, MistDrive, MistField } from './mist-field.ts';
import { createMistDrive, createMistField, MIST, stepDrive, stepField, wakeRim } from './mist-field.ts';
import type { WakeRim } from './mist-field.ts';
import type { WakeStage } from '../../sim/world/wake.ts';
import type { VoidLight } from './void-light.ts';
import { createVoidLight, VOID_LIGHT } from './void-light.ts';
import type { WayLight } from './way-light.ts';
import type { ShorePlace } from './shore-place.ts';
import { placeToDraw, samePlace, wantedPlace } from './shore-place.ts';
import { GROUND_FRAGMENT, GROUND_VERTEX, MIST_FRAGMENT, MIST_LAYER_FRAGMENT, MIST_SKIP, MIST_VERTEX, MOTE_FRAGMENT, MOTE_VERTEX } from './void-shaders.ts';
import { postBufferTarget } from './scene-pass.ts';
import { beforeScene, repeatableHook, sceneOf } from './scene-hooks.ts';
import type { LifeEvent } from './life-view.ts';
import type { ViewFocus, ZoneView } from './zone-view.ts';
import { FIGURE_GAUGE } from './figure-gauge.ts';
import type { BodySpan } from './figure-gauge.ts';
import type { WakeFloor, WakeGround } from './wake-ground.ts';
import { createWakeGround } from './wake-ground.ts';
import type { WakeLights } from './wake-light.ts';
import { createWakeLights, wakeCameraYaw, wakeLit } from './wake-light.ts';
import { WAKE_LAMPS } from './character-loader.ts';
import { CAMERA } from './iso-camera.ts';
import type { LampGlow, MistLamps } from './mist-lamps.ts';
import { lampGlow } from './mist-lamps.ts';
import type { MistWallView } from './mist-wall.ts';
import { buildMistWall } from './mist-wall.ts';
import type { MistDetail, MistSheet } from './mist-detail.ts';
import { MIST_DETAIL, sheetOpacities } from './mist-detail.ts';
import type { WakeWisps } from './wake-wisps.ts';
import type { VoidGlimpses } from './void-glimpse.ts';
import { glimpseOrder, glimpseTurn, VOID_GLIMPSE } from './void-glimpse.ts';
import { createWakeWisps } from './wake-wisps.ts';
import { stormTint } from './void-tint.ts';
import { createVoidNoise, VOID_NOISE } from './void-noise.ts';
import { firstWake, WAKE_ARCH, wakeArchAt, wakeArchLeft, WAKE_MIST } from '../opening/wake-reveal.ts';
import { createWakeLightBake, type WakeLightBake } from './wake-light-bake.ts';

export const VOID_VIEW = {
  groundSize: 240,
  groundOrder: 1,
  groundColor: 0xbabfc4,
  groundShade: 0x959ba2,
  ripple: 0.06,
  stormDull: 0.94,
  heroShadow: 0.32,
  mistSize: 150,
  mistColor: 0xeef0f2,
  stormColor: 0x9097a0,
  deepColor: 0x4b535d,
  nearClear: 3,
  farStorm: 30,
  flashColor: 0xd8e4ff,
  lightColor: 0xfff1d6,
  layers: [
    { height: 0.5, opacity: 0.42, scale: 0.21, drift: 0.11, need: 0.4, tear: 0.5, warp: 1.4, streak: 0.85 },
    { height: 1.1, opacity: 0.42, scale: 0.17, drift: 0.09, need: 0.41, tear: 0.55, warp: 1.9, streak: 0.4 },
    { height: 2.1, opacity: 0.45, scale: 0.14, drift: 0.075, need: 0.42, tear: 0.6, warp: 2.4, streak: 0.15 },
    { height: 3.3, opacity: 0.48, scale: 0.11, drift: 0.06, need: 0.43, tear: 0.65, warp: 2.9, streak: 0 },
    { height: 4.8, opacity: 0.52, scale: 0.085, drift: 0.045, need: 0.44, tear: 0.7, warp: 3.4, streak: 0 },
  ],
  tiers: {
    desktop: { cells: 96, layers: [0, 1, 2, 3, 4], octaves: 3, motes: 260 },
    mobile: { cells: 48, layers: [0, 2, 4], octaves: 2, motes: 110 },
  },
  edgeFeather: 0.3,
  fray: 0.85,
  figureClear: { inner: 1.15, outer: 2.7, margin: 0.45, lying: 0.35, riseShare: 0.3 },
  thick: { thinBy: 0.4, floor: 0.9, boost: 1.5, near: 2.5, far: 9 },
  bed: { radius: 2.6, contact: 0.62, soft: 0.34 },
  clearing: { color: 0xdde1e5, radius: 4.6, amount: 0.9, grain: 0.09, sheen: 0.05 },
  bodyClear: { inner: 0.75, outer: 1.5, low: 0.1, high: 0.35 },
  rest: { tear: 1.8, feather: 1.7, breathe: 0.3, curl: 0.24 },
  restWall: 0.5,
  dither: 1.5,
  motionRate: 2.2,
  rockColor: 0x1d2026,
  rockShade: 0x0d0f12,
  heroPool: { radius: 1.5, strength: 0.16, color: 0x9fb4cc },
  poolClear: { inner: 3.5, outer: 6.5 },
  firePool: { radius: 6.5, sharpness: 1.6 },
  warmGround: { base: 0.8, glint: 0.22, ripple: 0.12 },
  lightHalo: { spare: 13, glow: 7, amount: 0.9 },
  scatter: { reach: 26, width: 5, amount: 1, fog: 0.8, halo: 6, color: 0xffc98e },
  shoreFray: 9,
  shoreRate: 0.8,
  shoreLeaveRate: 5,
  wallLight: 0.18,
  glimpseOpacity: 0.9,
  glimpseRate: 2.4,
  glimpseShare: 0.86,
  stillBelow: 0.4,
  seedStep: 17.3,
  moteRise: 0.5,
  moteLift: 0.3,
  speedSmoothing: 6,
  firstFlash: 3,
  flashMin: 6,
  flashMax: 15,
  flashNear: 20,
  flashFar: 42,
  flashReach: 16,
  flashRise: 0.06,
  flashDecay: 2.6,
  flickerAt: 0.16,
  flickerPower: 0.65,
  moteBox: { x: 46, y: 7, z: 46 },
  moteSize: 1.7,
  moteColor: 0xc9ced4,
  moteOpacity: 0.32,
  moteDrift: 0.35,
  maxPixelRatio: 1.5,
  eyeFade: { near: 1.2, far: 4.5, above: 0.8 },
  graze: { flat: 0.05, full: 0.22 },
  haze: { near: 7, far: 20 },
  land: { from: -14, to: -7, bank: 26 },
  bankSolid: 0.95,
  landFlash: { intensity: 18, height: 14, lean: 1, away: 20 },
  bank: { length: 220, height: 10, back: 17, color: 0xeef0f2, lit: 0xffffff, opacity: 0.8 },
  thinMist: 0.6,
  shadeScale: 0.5,
} as const;

interface MistLayer {
  readonly mesh: Mesh;
  readonly shade: Mesh;
  readonly shadeMaterial: ShaderMaterial;
  readonly material: ShaderMaterial;
  readonly target: WebGLRenderTarget;
  readonly which: number;
  readonly opacity: IUniform<number>;
}

function unhooked(): void {}

function showSheet(layer: MistLayer | undefined, opacity: number | null): void {
  if (layer === undefined) return;
  layer.mesh.visible = opacity !== null;
  if (opacity !== null) layer.opacity.value = opacity;
}

export function shadeSize(full: number, scale: number = VOID_VIEW.shadeScale): number {
  return Math.max(1, Math.round(full * scale));
}

interface Lightning {
  wait: number;
  flash: number;
  flicker: number;
  readonly at: Vector2;
}

type Uniforms = Record<string, IUniform>;

function color(hex: number): IUniform<Color> {
  return { value: new Color(hex) };
}

function moteGeometry(count: number): BufferGeometry {
  const positions: Float32Array = new Float32Array(count * 3);
  const drifts: Float32Array = new Float32Array(count * 3);
  for (let index: number = 0; index < count; index += 1) {
    positions[index * 3] = Math.random() * VOID_VIEW.moteBox.x;
    positions[index * 3 + 1] = Math.random() * VOID_VIEW.moteBox.y;
    positions[index * 3 + 2] = Math.random() * VOID_VIEW.moteBox.z;
    drifts[index * 3] = (Math.random() - 0.5) * VOID_VIEW.moteDrift;
    drifts[index * 3 + 1] = (Math.random() - VOID_VIEW.moteLift) * VOID_VIEW.moteDrift * VOID_VIEW.moteRise;
    drifts[index * 3 + 2] = (Math.random() - 0.5) * VOID_VIEW.moteDrift;
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('drift', new BufferAttribute(drifts, 3));
  return geometry;
}

type VoidTier = (typeof VOID_VIEW.tiers)[QualityName];

function eddyUniforms(): Vector4[] {
  return Array.from({ length: MIST.eddies }, (): Vector4 => new Vector4(0, 0, 0, 0));
}

function shiftedEddies(eddies: readonly Eddy[], target: Vector4[]): void {
  target.forEach((slot: Vector4, index: number): void => {
    const eddy: Eddy | undefined = eddies[index];
    if (eddy === undefined) slot.set(0, 0, 0, 0);
    else slot.set(eddy.at.x, eddy.at.z, eddy.spin, Math.max(0, eddy.life));
  });
}

function landShare(ashore: number): number {
  const t: number = Math.min(1, Math.max(0, (ashore - VOID_VIEW.land.from) / (VOID_VIEW.land.to - VOID_VIEW.land.from)));
  return t * t * (3 - 2 * t);
}

function figureOpen(rise: number): number {
  const t: number = Math.min(1, Math.max(0, rise / VOID_VIEW.figureClear.riseShare));
  return VOID_VIEW.figureClear.lying + (1 - VOID_VIEW.figureClear.lying) * t * t * (3 - 2 * t);
}

function wakeThick(front: number): number {
  const t: number = Math.min(1, Math.max(0, front / VOID_VIEW.thick.thinBy));
  return 1 - t * t * (3 - 2 * t);
}

function findsIn(world: World): Vec2[] {
  const items: Vec2[] = world.ground.flatMap((ground: GroundItem): Vec2[] => (ground.find === null ? [] : [{ x: ground.pos.x - world.shift.x, z: ground.pos.z - world.shift.z }]));
  const lights: Vec2[] = world.zone.exits.flatMap((exit: ZoneExit): Vec2[] => (exit.hiddenWhenLocked && allHold(world, exit.requires) ? [{ x: exit.x - world.shift.x, z: exit.z - world.shift.z }] : []));
  return [...items, ...lights];
}

let sharedNoise: DataTexture | null = null;

export function voidNoiseTexture(): DataTexture {
  sharedNoise ??= createVoidNoise();
  return sharedNoise;
}

function aimStrike(glow: LampGlow, hero: Vec2, floor: number, strike: Vector2): void {
  const { height, lean, away } = VOID_VIEW.landFlash;
  glow.at.set(hero.x + (strike.x - hero.x) * lean * away, floor + height * away, hero.z + (strike.y - hero.z) * lean * away);
}

export function buildVoidView(zone: ZoneDef, quality: QualityName, floor: WakeFloor | null, glimpse: VoidGlimpses | null, lamps: MistLamps): ZoneView {
  const tier: VoidTier = VOID_VIEW.tiers[quality];
  const defines: Record<string, number | string> = { VOID_OCTAVES: tier.octaves, VOID_EDDIES: MIST.eddies, VOID_NOISE_SIZE: VOID_NOISE.size.toFixed(1) };
  const noiseTexture: DataTexture = voidNoiseTexture();
  const noise: IUniform<DataTexture> = { value: noiseTexture };
  const group: Group = new Group();
  const shift: IUniform<Vector2> = { value: new Vector2() };
  const hero: IUniform<Vector2> = { value: new Vector2() };
  const time: IUniform<number> = { value: 0 };
  const flash: IUniform<number> = { value: 0 };
  const flashPos: IUniform<Vector2> = { value: new Vector2() };
  const flashReach: IUniform<number> = { value: VOID_VIEW.flashReach };
  const flashColor: IUniform<Color> = color(VOID_VIEW.flashColor);
  const dir: IUniform<Vector2> = { value: new Vector2(0, 1) };
  const eyeFade: IUniform<Vector3> = { value: new Vector3(VOID_VIEW.eyeFade.near, VOID_VIEW.eyeFade.far, VOID_VIEW.eyeFade.above) };
  const eddies: IUniform<Vector4[]> = { value: eddyUniforms() };
  const rim: IUniform<Vector3> = { value: new Vector3(0, 0, 1) };
  const thick: IUniform<number> = { value: 0 };
  const body: IUniform<Vector4> = { value: new Vector4() };
  const bed: IUniform<Vector4> = { value: new Vector4(0, VOID_VIEW.bed.radius, VOID_VIEW.bed.contact, VOID_VIEW.bed.soft) };
  const wakeLights: WakeLights = createWakeLights();
  const wakeBake: WakeLightBake = createWakeLightBake(zone.id);
  const wakeGround: WakeGround = createWakeGround(floor, noiseTexture, time);
  const field: MistField = createMistField(tier.cells);
  const drive: MistDrive = createMistDrive();
  const fieldTexture: DataTexture = new DataTexture(field.bytes, tier.cells, tier.cells, RedFormat);
  fieldTexture.wrapS = RepeatWrapping;
  fieldTexture.wrapT = RepeatWrapping;
  fieldTexture.magFilter = LinearFilter;
  fieldTexture.minFilter = LinearFilter;
  fieldTexture.needsUpdate = true;
  const fieldUniform: IUniform<DataTexture> = { value: fieldTexture };
  const fieldSize: IUniform<number> = { value: tier.cells };
  const dither: IUniform<number> = { value: VOID_VIEW.dither / 255 };
  const shoreLine: IUniform<Vector4> = { value: new Vector4(0, 0, 1, 0) };
  const shoreLook: IUniform<Vector3> = { value: new Vector3(1, 0, VOID_VIEW.shoreFray) };
  const figure: IUniform<Vector3> = { value: new Vector3(FIGURE_GAUGE.fallback, VOID_VIEW.figureClear.inner, VOID_VIEW.figureClear.outer) };
  const motion: IUniform<number> = { value: 0 };
  const light: VoidLight = createVoidLight(zone.floorHeight);
  group.add(light.group);
  group.add(lamps.group);
  const wakeWisps: WakeWisps = createWakeWisps(quality, time, body, dither);
  group.add(wakeWisps.mesh);
  if (glimpse !== null) group.add(glimpse.group);

  const bankSolid: IUniform<number> = { value: 0 };
  const land: IUniform<Vector3> = { value: new Vector3(VOID_VIEW.land.from, VOID_VIEW.land.to, VOID_VIEW.land.bank) };
  const landFlash: LampGlow = lampGlow(VOID_VIEW.flashColor, 0, 0);
  const walkingLights: readonly LampGlow[] = [light.fire, landFlash];
  const bank: MistWallView = buildMistWall({ from: { x: -VOID_VIEW.bank.length / 2, z: 0 }, to: { x: VOID_VIEW.bank.length / 2, z: 0 }, height: VOID_VIEW.bank.height }, { color: VOID_VIEW.bank.color, lit: VOID_VIEW.bank.lit, opacity: VOID_VIEW.bank.opacity });
  bank.group.visible = false;
  group.add(bank.group);
  const scatter: IUniform<Vector4> = { value: new Vector4(VOID_VIEW.scatter.reach, VOID_VIEW.scatter.width, VOID_VIEW.scatter.amount, VOID_VIEW.scatter.fog) };
  const terrainColor: IUniform<Color> = color(VOID_VIEW.groundColor);
  const terrainShade: IUniform<Color> = color(VOID_VIEW.groundShade);
  const wakePale: IUniform<Color> = color(VOID_VIEW.clearing.color);
  const mistColor: IUniform<Color> = color(VOID_VIEW.mistColor);
  const stormColor: IUniform<Color> = color(VOID_VIEW.stormColor);
  const deepColor: IUniform<Color> = color(VOID_VIEW.deepColor);
  const moteColor: IUniform<Color> = color(VOID_VIEW.moteColor);
  const bankColor: IUniform<Color> = color(VOID_VIEW.bank.color);
  const bankLit: IUniform<Color> = color(VOID_VIEW.bank.lit);
  bank.tint(bankColor.value, bankLit.value);
  const wakeAir: IUniform<number> = { value: 0 };
  const tintStorm: (amount: number) => void = stormTint([
    { shown: terrainColor.value, calm: VOID_VIEW.groundColor, storm: WAKE_MIST.ground },
    { shown: terrainShade.value, calm: VOID_VIEW.groundShade, storm: WAKE_MIST.groundShade },
    { shown: wakePale.value, calm: VOID_VIEW.clearing.color, storm: WAKE_MIST.pale },
    { shown: mistColor.value, calm: VOID_VIEW.mistColor, storm: WAKE_MIST.mist },
    { shown: stormColor.value, calm: VOID_VIEW.stormColor, storm: WAKE_MIST.storm },
    { shown: deepColor.value, calm: VOID_VIEW.deepColor, storm: WAKE_MIST.deep },
    { shown: moteColor.value, calm: VOID_VIEW.moteColor, storm: WAKE_MIST.mote },
    { shown: bankColor.value, calm: VOID_VIEW.bank.color, storm: WAKE_MIST.bank },
    { shown: bankLit.value, calm: VOID_VIEW.bank.lit, storm: WAKE_MIST.bankLit },
    ...(glimpse === null ? [] : [{ shown: glimpse.uniforms.uVeilMist.value, calm: VOID_GLIMPSE.mist, storm: WAKE_MIST.ruin }]),
  ]);
  const pearl: IUniform<number> = { value: 1 };
  const groundUniforms: Uniforms = UniformsUtils.merge([UniformsLib.fog]);
  Object.assign(groundUniforms, wakeBake.uniforms);
  Object.assign(groundUniforms, wakeGround.uniforms);
  Object.assign(groundUniforms, { uColor: terrainColor, uShade: terrainShade, uFlashColor: flashColor, uShift: shift, uHero: hero, uFlashPos: flashPos, uFlash: flash, uFlashReach: flashReach, uRipple: { value: VOID_VIEW.ripple }, uPearl: pearl, uShadow: { value: VOID_VIEW.heroShadow }, uDither: dither, uHaze: { value: new Vector2(VOID_VIEW.haze.near, VOID_VIEW.haze.far) }, uMist: mistColor, uShore: shoreLine, uShoreLook: shoreLook, uLand: land, uRock: color(VOID_VIEW.rockColor), uRockShade: color(VOID_VIEW.rockShade), uLight: light.uniform, uLightColor: color(VOID_LIGHT.color), uWarmCore: color(VOID_VIEW.lightColor), uWarmGround: { value: new Vector3(VOID_VIEW.warmGround.base, VOID_VIEW.warmGround.glint, VOID_VIEW.warmGround.ripple) }, uScatter: scatter, uScatterHalo: { value: VOID_VIEW.scatter.halo }, uScatterColor: color(VOID_VIEW.scatter.color), uLift: { value: new Vector4(VOID_VIEW.heroPool.radius, VOID_VIEW.heroPool.strength, VOID_VIEW.firePool.sharpness, VOID_VIEW.firePool.radius) }, uLiftColor: color(VOID_VIEW.heroPool.color), uNoise: noise, uBody: body, uBed: bed, uPale: wakePale, uClear: { value: new Vector4(VOID_VIEW.clearing.radius, VOID_VIEW.clearing.amount, VOID_VIEW.clearing.grain, VOID_VIEW.clearing.sheen) } });
  const groundMaterial: ShaderMaterial = new ShaderMaterial({ uniforms: groundUniforms, defines, vertexShader: GROUND_VERTEX, fragmentShader: GROUND_FRAGMENT, fog: true });
  const groundGeometry: PlaneGeometry = new PlaneGeometry(VOID_VIEW.groundSize, VOID_VIEW.groundSize);
  const ground: Mesh = new Mesh(groundGeometry, groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = zone.floorHeight;
  ground.renderOrder = VOID_VIEW.groundOrder;
  group.add(ground);

  const mistGeometry: PlaneGeometry = new PlaneGeometry(VOID_VIEW.mistSize, VOID_VIEW.mistSize);
  const screen: IUniform<Vector2> = { value: new Vector2(1, 1) };
  const landGone: IUniform<Vector2> = { value: new Vector2(MIST_SKIP.shown, VOID_VIEW.shoreFray / 2 + MIST_SKIP.body) };
  const layers: MistLayer[] = tier.layers.map((which: number, index: number): MistLayer => {
    const layer = VOID_VIEW.layers[which] ?? VOID_VIEW.layers[0];
    const height: IUniform<number> = { value: layer.height };
    const opacity: IUniform<number> = { value: layer.opacity };
    const seed: IUniform<number> = { value: which * VOID_VIEW.seedStep };
    const shadeMaterial: ShaderMaterial = new ShaderMaterial({
      uniforms: { uMist: mistColor, uStorm: stormColor, uDeep: deepColor, uHero: hero, uNear: { value: new Vector2(VOID_VIEW.nearClear, VOID_VIEW.farStorm) }, uFlashColor: flashColor, uShift: shift, uEyeFade: eyeFade, uRim: rim, uBodyClear: { value: new Vector4(VOID_VIEW.bodyClear.inner, VOID_VIEW.bodyClear.outer, VOID_VIEW.bodyClear.low, VOID_VIEW.bodyClear.high) }, uThick: thick, uThickness: { value: new Vector4(VOID_VIEW.thick.floor, VOID_VIEW.thick.boost, VOID_VIEW.thick.near, VOID_VIEW.thick.far) }, uBody: body, uGraze: { value: new Vector2(VOID_VIEW.graze.flat, VOID_VIEW.graze.full) }, uFlashPos: flashPos, uFlash: flash, uFlashReach: flashReach, uTime: time, uHeight: height, uOpacity: opacity, uSeed: seed, uScale: { value: layer.scale }, uDrift: { value: layer.drift }, uDir: dir, uSpan: { value: MIST.span }, uNeed: { value: layer.need }, uTear: { value: layer.tear }, uWarp: { value: layer.warp }, uFeather: { value: VOID_VIEW.edgeFeather }, uFray: { value: VOID_VIEW.fray }, uFigure: figure, uRest: { value: new Vector4(VOID_VIEW.rest.tear, VOID_VIEW.rest.feather, VOID_VIEW.rest.breathe, VOID_VIEW.rest.curl) }, uMotion: motion, uRestWall: { value: VOID_VIEW.restWall }, uFieldReach: { value: (MIST.span / 2) * MIST.edgeEnd }, uStreak: { value: layer.streak }, uWall: { value: VOID_VIEW.wallLight }, uEddyRadius: { value: MIST.eddyRadius }, uEddies: eddies, uField: fieldUniform, uFieldSize: fieldSize, uLight: light.uniform, uLightColor: color(VOID_VIEW.lightColor), uShore: shoreLine, uShoreLook: shoreLook, uLand: land, uBankSolid: bankSolid, uPoolClear: { value: new Vector2(VOID_VIEW.poolClear.inner, VOID_VIEW.poolClear.outer) }, uThinMist: { value: VOID_VIEW.thinMist }, uHalo: { value: new Vector3(VOID_VIEW.lightHalo.spare, VOID_VIEW.lightHalo.glow, VOID_VIEW.lightHalo.amount) }, uScatter: scatter, uScatterHalo: { value: VOID_VIEW.scatter.halo }, uScatterColor: color(VOID_VIEW.scatter.color), uLandGone: landGone, uNoise: noise },
      defines,
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    shadeMaterial.uniforms['uWakeAir'] = wakeAir;
    shadeMaterial.uniforms['uBankCrest'] = color(WAKE_MIST.crest);
    const target: WebGLRenderTarget = postBufferTarget(false);
    const material: ShaderMaterial = new ShaderMaterial({
      uniforms: { uShade: { value: target.texture }, uScreen: screen, uShift: shift, uEyeFade: eyeFade, uShore: shoreLine, uShoreLook: shoreLook, uLand: land, uLandGone: landGone, uHeight: height, uSeed: seed, uDither: dither },
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_LAYER_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    const mesh: Mesh = new Mesh(mistGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = zone.floorHeight + layer.height;
    mesh.renderOrder = 10 + index;
    mesh.frustumCulled = false;
    group.add(mesh);
    const shade: Mesh = new Mesh(mistGeometry, shadeMaterial);
    shade.rotation.x = -Math.PI / 2;
    shade.frustumCulled = false;
    return { mesh, shade, shadeMaterial, material, target, which, opacity };
  });

  const sheets: readonly MistSheet[] = layers.map((layer: MistLayer): MistSheet => ({ which: layer.which, opacity: layer.opacity.value }));
  let shadeScale: number = VOID_VIEW.shadeScale;
  const clearColor: Color = new Color();
  const shadeLayers = (renderer: WebGLRenderer, camera: Camera): void => {
    if (!group.visible || layers.length === 0) return;
    const outer: WebGLRenderTarget | null = renderer.getRenderTarget();
    if (outer === null) renderer.getDrawingBufferSize(screen.value);
    else screen.value.set(outer.width, outer.height);
    const width: number = shadeSize(screen.value.x, shadeScale);
    const height: number = shadeSize(screen.value.y, shadeScale);
    const autoClear: boolean = renderer.autoClear;
    renderer.getClearColor(clearColor);
    const clearAlpha: number = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    for (const layer of layers) {
      if (!layer.mesh.visible) continue;
      if (layer.target.width !== width || layer.target.height !== height) layer.target.setSize(width, height);
      layer.shade.position.copy(layer.mesh.position);
      layer.shade.updateMatrixWorld();
      renderer.setRenderTarget(layer.target);
      renderer.clear(true, false, false);
      renderer.render(layer.shade, camera);
    }
    renderer.setClearColor(clearColor, clearAlpha);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(outer);
  };
  let hookedScene: Scene | null = null;
  let unhook: () => void = unhooked;
  const hookScene = (): void => {
    const scene: Scene | null = sceneOf(group);
    if (scene === hookedScene) return;
    unhook();
    hookedScene = scene;
    unhook = scene === null ? unhooked : beforeScene(scene, repeatableHook(shadeLayers));
  };
  group.addEventListener('added', hookScene);
  group.addEventListener('removed', hookScene);

  const moteOpacity: IUniform<number> = { value: VOID_VIEW.moteOpacity };
  const moteMaterial: ShaderMaterial = new ShaderMaterial({
    uniforms: { uHero: hero, uShift: shift, uBox: { value: new Vector3(VOID_VIEW.moteBox.x, VOID_VIEW.moteBox.y, VOID_VIEW.moteBox.z) }, uTime: time, uSize: { value: VOID_VIEW.moteSize }, uPixelRatio: { value: Math.min(Number.isFinite(globalThis.devicePixelRatio) ? globalThis.devicePixelRatio : 1, VOID_VIEW.maxPixelRatio) }, uColor: moteColor, uOpacity: moteOpacity },
    vertexShader: MOTE_VERTEX,
    fragmentShader: MOTE_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const moteGeometryBuilt: BufferGeometry = moteGeometry(tier.motes);
  const motes: Points = new Points(moteGeometryBuilt, moteMaterial);
  motes.frustumCulled = false;
  motes.renderOrder = 9;
  group.add(motes);

  const lightning: Lightning = { wait: VOID_VIEW.firstFlash, flash: 0, flicker: -1, at: new Vector2() };
  let last: Vec2 | null = null;
  let lastShift: Vec2 | null = null;
  let speed: number = 0;
  let glimpseAlpha: number = 0;
  let glimpseFor: MistDrive['gust'] = null;
  let glimpseWhich: number = -1;
  let wakeArch: boolean = false;
  let wakeArchGone: boolean = false;
  let onLand: number = 0;
  let shorePlace: ShorePlace | null = null;

  const strike = (world: World): void => {
    const angle: number = Math.random() * Math.PI * 2;
    const reach: number = VOID_VIEW.flashNear + Math.random() * (VOID_VIEW.flashFar - VOID_VIEW.flashNear);
    lightning.at.set(world.player.pos.x + Math.cos(angle) * reach, world.player.pos.z + Math.sin(angle) * reach);
    lightning.flash = 1;
    lightning.flicker = VOID_VIEW.flickerAt;
    lightning.wait = VOID_VIEW.flashMin + Math.random() * (VOID_VIEW.flashMax - VOID_VIEW.flashMin);
  };

  const stepLightning = (world: World, dt: number): void => {
    lightning.wait -= dt;
    if (lightning.wait <= 0) strike(world);
    lightning.flash = Math.max(0, lightning.flash - VOID_VIEW.flashDecay * dt * Math.max(0.25, lightning.flash));
    if (lightning.flicker > 0) {
      lightning.flicker -= dt;
      if (lightning.flicker <= 0) lightning.flash = Math.max(lightning.flash, VOID_VIEW.flickerPower);
    }
    flash.value += (lightning.flash - flash.value) * Math.min(1, dt / VOID_VIEW.flashRise);
    flashPos.value.copy(lightning.at);
  };

  const stepGustGlimpse = (shown: VoidGlimpses, world: World, dt: number): void => {
    const gust: MistDrive['gust'] = drive.gust;
    if (gust !== null && gust !== glimpseFor && !gust.aimed && world.shore === null) {
      glimpseFor = gust;
      const reach: number = MIST.gustReach * VOID_VIEW.glimpseShare;
      shown.group.position.set(world.player.pos.x + gust.dir.x * reach, zone.floorHeight, world.player.pos.z + gust.dir.z * reach);
      shown.group.rotation.y = glimpseTurn(CAMERA.yawDegrees, Math.random());
      glimpseWhich = glimpseOrder(shown.count, glimpseWhich, Math.random());
      shown.uniforms.uVeilHaze.value.x = VOID_GLIMPSE.haze.near;
      shown.uniforms.uVeilTop.value.x = VOID_GLIMPSE.top.from;
      shown.show(glimpseWhich);
    }
    const wanted: number = gust !== null && !gust.aimed && world.shore === null ? gust.strength * VOID_VIEW.glimpseOpacity : 0;
    glimpseAlpha += (wanted - glimpseAlpha) * Math.min(1, dt * VOID_VIEW.glimpseRate);
  };

  const stepGlimpse = (shown: VoidGlimpses, world: World, dt: number): void => {
    const waking: number = firstWake(world) ? wakeArchAt(world.wake?.elapsed ?? 0) : 0;
    if (waking > 0) {
      if (!wakeArch) {
        const pos: Vec2 = world.player.pos;
        shown.group.position.set(pos.x + WAKE_ARCH.offsetX, zone.floorHeight, pos.z + WAKE_ARCH.offsetZ);
        shown.group.rotation.y = glimpseTurn(CAMERA.yawDegrees, WAKE_ARCH.turn);
        shown.group.scale.setScalar(WAKE_ARCH.scale);
        shown.uniforms.uVeilHaze.value.x = WAKE_ARCH.nearHaze;
        shown.uniforms.uVeilTop.value.x = WAKE_ARCH.crest;
        shown.uniforms.uVeilBury.value.x = WAKE_ARCH.bury;
        glimpseWhich = 0;
        shown.show(glimpseWhich);
        wakeArch = true;
      }
      glimpseAlpha = waking * VOID_VIEW.glimpseOpacity;
      wakeArchGone = false;
    } else if (wakeArch) {
      wakeArchGone ||= wakeArchLeft(Math.hypot(world.player.pos.x - shown.group.position.x, world.player.pos.z - shown.group.position.z));
      if (wakeArchGone) glimpseAlpha = Math.max(0, glimpseAlpha - dt * WAKE_ARCH.fadeRate);
      wakeArch = glimpseAlpha > 0;
      if (!wakeArch) {
        shown.group.scale.setScalar(1);
        shown.uniforms.uVeilBury.value.x = VOID_GLIMPSE.bury.depth;
      }
    } else {
      stepGustGlimpse(shown, world, dt);
    }
    shown.uniforms.uVeilShow.value = glimpseAlpha;
    shown.uniforms.uVeilSolid.value = wakeArch ? 1 : 0;
    wakeBake.place(shown.group.position.x, shown.group.position.z, wakeArch ? glimpseAlpha : 0);
    shown.uniforms.uVeilTime.value = time.value;
    shown.uniforms.uVeilHero.value.set(world.player.pos.x, world.player.pos.z);
    shown.group.visible = shown.count > 0 && glimpseAlpha > 0.01;
  };

  const follow = (world: World, dt: number, look: Vec2 | null): void => {
    motion.value += (drive.momentum - motion.value) * Math.min(1, dt * VOID_VIEW.motionRate);
    const pos: Vec2 = world.player.pos;
    const before: Vec2 = lastShift ?? world.shift;
    const moved: Vec2 = { x: world.shift.x - before.x, z: world.shift.z - before.z };
    lastShift = { x: world.shift.x, z: world.shift.z };
    lightning.at.x += moved.x;
    lightning.at.y += moved.z;
    if (glimpse !== null) glimpse.group.position.set(glimpse.group.position.x + moved.x, zone.floorHeight, glimpse.group.position.z + moved.z);
    const arriving: boolean = last === null;
    last ??= { x: pos.x, z: pos.z };
    const stepX: number = pos.x - last.x - moved.x;
    const stepZ: number = pos.z - last.z - moved.z;
    last = { x: pos.x, z: pos.z };
    const instant: number = dt > 0 ? Math.hypot(stepX, stepZ) / dt : 0;
    speed += (instant - speed) * Math.min(1, dt * VOID_VIEW.speedSmoothing);
    const moveDir: Vec2 | null = instant > VOID_VIEW.stillBelow ? { x: stepX / (instant * dt), z: stepZ / (instant * dt) } : null;
    const lookAway: number = look === null ? 0 : Math.hypot(look.x - pos.x, look.z - pos.z);
    const lookDir: Vec2 | null = look === null || lookAway < VOID_VIEW.stillBelow ? null : { x: (look.x - pos.x) / lookAway, z: (look.z - pos.z) / lookAway };
    const anchored: Vec2 = { x: pos.x - world.shift.x, z: pos.z - world.shift.z };
    const lying: boolean = world.wake !== null;
    const stage: WakeStage | null = world.wake === null ? null : wakeStage(world.wake.plan, world.wake.elapsed);
    const front: number | null = stage === null ? null : stage.front;
    const wave: WakeRim | null = stage === null ? null : wakeRim(stage.stir, stage.front);
    rim.value.set(wave === null ? 0 : wave.radius, wave === null ? 0 : wave.strength, wave === null ? 1 : wave.width);
    stepDrive(drive, { hero: anchored, speed: lying ? 0 : speed, maxSpeed: world.player.stats.moveSpeed, moveDir: lying ? null : moveDir, look: lying ? null : lookDir, finds: findsIn(world), wake: front, dt, random: Math.random });
    stepField(field, drive, anchored, dt);
    fieldTexture.needsUpdate = true;
    dir.value.set(drive.dir.x, drive.dir.z);
    shiftedEddies(drive.eddies, eddies.value);
    const wanted: ShorePlace | null = (world.zone.void?.shore ?? null) === null ? null : wantedPlace(world);
    const drawn: ShorePlace | null = arriving ? wanted : placeToDraw(shorePlace, wanted, shoreLook.value.y);
    const staying: boolean = drawn !== null && samePlace(drawn, wanted);
    if (!samePlace(shorePlace, drawn)) shoreLook.value.y = arriving ? 1 : 0;
    shorePlace = drawn;
    const shore: ShorePlace | null = drawn === null ? null : { at: { x: drawn.at.x + world.shift.x, z: drawn.at.z + world.shift.z }, facing: drawn.facing };
    if (drawn !== null) shoreLine.value.set(drawn.at.x, drawn.at.z, drawn.facing.x, drawn.facing.z);
    shoreLook.value.x = world.zone.void?.shore?.thin ?? shoreLook.value.x;
    shoreLook.value.y += ((staying ? 1 : 0) - shoreLook.value.y) * Math.min(1, dt * (staying ? VOID_VIEW.shoreRate : VOID_VIEW.shoreLeaveRate));
    hero.value.set(pos.x, pos.z);
    onLand = shore === null ? 0 : shoreLook.value.y * landShare((pos.x - shore.at.x) * shore.facing.x + (pos.z - shore.at.z) * shore.facing.z);
    moteOpacity.value = VOID_VIEW.moteOpacity * (1 - onLand);
    bankSolid.value = VOID_VIEW.bankSolid * onLand;
    bank.group.visible = shore !== null && shoreLook.value.y > 0.01;
    if (shore !== null) {
      bank.group.position.set(shore.at.x - shore.facing.x * VOID_VIEW.bank.back, zone.floorHeight, shore.at.z - shore.facing.z * VOID_VIEW.bank.back);
      bank.group.rotation.y = Math.atan2(-shore.facing.x, -shore.facing.z);
    }
  };

  return {
    zone,
    group,
    torches: [],
    flames: [],
    lightsVersion: 0,
    takeLifeEvents(): LifeEvent[] {
      return [];
    },
    wayLight: (world: World): WayLight | null => light.way(world),
    ready: Promise.all([glimpse?.ready, wakeBake.prepare(), wakeGround.ready]).then((): void => undefined),
    setGraphics(preset: GraphicsPreset): void {
      lamps.show(preset.lights);
      const detail: MistDetail = MIST_DETAIL[preset.mist];
      shadeScale = detail.shadeScale;
      sheetOpacities(sheets, detail).forEach((opacity: number | null, index: number): void => showSheet(layers[index], opacity));
    },
    withLamps: lamps.withLamps,
    update(now: number, dt: number, world: World, focus: ViewFocus): void {
      time.value = now;
      tintStorm(focus.storm ?? 0);
      wakeAir.value = focus.wakeAir ?? 0;
      pearl.value = 1 - (focus.storm ?? 0) * VOID_VIEW.stormDull;
      shift.value.set(world.shift.x, world.shift.z);
      const stage: WakeStage | null = world.wake === null ? null : wakeStage(world.wake.plan, world.wake.elapsed);
      const open: number = stage === null ? 1 : figureOpen(stage.rise);
      thick.value = stage === null ? 0 : wakeThick(stage.front);
      const inner: number = Math.max(VOID_VIEW.figureClear.inner, focus.figure.reach + VOID_VIEW.figureClear.margin) * open;
      figure.value.set(focus.figure.height, inner, inner + (VOID_VIEW.figureClear.outer - VOID_VIEW.figureClear.inner) * open);
      follow(world, dt, focus.look);
      const span: BodySpan | null = focus.figure.span;
      const pos: Vec2 = world.player.pos;
      body.value.set(span === null ? pos.x : span.head.x, span === null ? pos.z : span.head.z, span === null ? pos.x : span.feet.x, span === null ? pos.z : span.feet.z);
      const lit: number = wakeLit(stage);
      bed.value.x = lit;
      WAKE_LAMPS.value = lit;
      wakeLights.update(pos, zone.floorHeight, lit, world.wake === null ? CAMERA.yawDegrees : wakeCameraYaw(world.wake.plan, world.wake.elapsed));
      wakeWisps.update(pos, zone.floorHeight, stage, world.wake === null ? 0 : world.wake.elapsed);
      stepLightning(world, dt);
      bank.update(now, flash.value, onLand);
      landFlash.intensity = flash.value * VOID_VIEW.landFlash.intensity * shoreLook.value.y;
      aimStrike(landFlash, pos, zone.floorHeight, lightning.at);
      if (glimpse !== null) stepGlimpse(glimpse, world, dt);
      if (wakeArch) wakeAir.value = Math.max(wakeAir.value, (glimpseAlpha / VOID_VIEW.glimpseOpacity) * (1 - shoreLook.value.y));
      light.update(world, now, dt);
      lamps.update(wakeLights.glows, walkingLights, dt);
      ground.position.set(world.player.pos.x, zone.floorHeight, world.player.pos.z);
      for (const layer of layers) layer.mesh.position.set(world.player.pos.x, layer.mesh.position.y, world.player.pos.z);
      hookScene();
    },
    dispose(): void {
      group.removeFromParent();
      groundGeometry.dispose();
      groundMaterial.dispose();
      mistGeometry.dispose();
      unhook();
      for (const layer of layers) {
        layer.material.dispose();
        layer.shadeMaterial.dispose();
        layer.target.dispose();
      }
      moteGeometryBuilt.dispose();
      moteMaterial.dispose();
      fieldTexture.dispose();
      glimpse?.dispose();
      light.dispose();
      lamps.dispose();
      wakeBake.dispose();
      WAKE_LAMPS.value = 0;
      wakeWisps.dispose();
      bank.dispose();
    },
  };
}
