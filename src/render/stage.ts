import type { Display } from '../settings/display.ts';
import { AUTO_DISPLAY, displayRatio, supportedSamples } from '../settings/display.ts';
import type { TemporalPass } from './temporal.ts';
import type { Camera, Object3D, Texture } from 'three';
import { Color, CustomToneMapping, DirectionalLight, Fog, HalfFloatType, HemisphereLight, PCFShadowMap, PerspectiveCamera, PointLight, Scene, ShaderChunk, SRGBColorSpace, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { ZoneAmbience } from '../../sim/content/types.ts';
import type { ZoneHeroLight } from '../../sim/content/road-types.ts';
import { DEFAULT_HERO_LIGHT } from '../../sim/content/parse-weather.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { SkyFlash } from './weather.ts';
import type { BodyDraws, GraphicsPreset } from '../settings/settings.ts';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { Pass } from 'three/addons/postprocessing/Pass.js';
import type { QualityTier } from '../mobile/quality.ts';
import { pixelRatioFor } from '../mobile/quality.ts';
import type { DrawnLook, FramePassBuilder, FramePasses } from './frame-passes.ts';
import { createFramePasses, disposePasses, sizePasses } from './frame-passes.ts';
import { RIM_LIGHT } from './character-loader.ts';
import { moonEdgeFor, MOON_EDGE } from './moon-edge.ts';
import { aimCutaway } from './prop-cutaway.ts';
import { aimFade } from './prop-fade.ts';
import { drawBystanders } from './body-detail.ts';
import { bodiesFor, bodyDraws, drawBodies } from './joined-body.ts';
import { leanBodyShadows } from './body-shadow.ts';
import { castBodyShadows } from './caster-fit.ts';
import { drawReflections, mirrorSight, RAIN_MIRROR } from './rain-mirror.ts';
import { setLampCamera } from './zone-light-slots.ts';
import { setPatchSamples } from './ground-patch.ts';
import type { GradeUniforms } from './grade.ts';
import { applyGrade, createGradeUniforms } from './grade.ts';
import type { Haze } from './haze.ts';
import { createHaze } from './haze.ts';
import { dullGlintOf } from './hero-glint.ts';
import { createOpeningEdgeAntialias, type OpeningEdgeAntialias } from './opening-edge-aa.ts';
import type { Timers } from '../backend/backend.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { GPU } from '../gpu-release.ts';
import { compileWithShadows } from './shadow-warm.ts';
import { resetWarmupCaches, unsorted } from './warm-up.ts';
import { askAnisotropyLimit } from '../three-kit/anisotropy-limit.ts';
import { installDarkLightSkip } from '../three-kit/dark-lights.ts';
import { installLitLampsFirst } from '../three-kit/lit-lamps-first.ts';
import { installPackedLamps } from '../three-kit/packed-lamps.ts';
import { installPointLightLoop } from '../three-kit/point-light-loop.ts';
import { installSafeNormals } from '../three-kit/safe-normals.ts';
import { holdPrograms } from '../three-kit/held-programs.ts';
import { compileUntilReady } from '../three-kit/compile-ready.ts';
import type { Linking } from '../three-kit/link-ready.ts';
import { installLinkReady } from '../three-kit/link-ready.ts';
import type { ProgramsLeft } from '../three-kit/program-prime.ts';
import type { DrawnPrograms } from '../three-kit/drawn-programs.ts';
import { createDrawnPrograms } from '../three-kit/drawn-programs.ts';
import { primeNextProgram, primeReadyPrograms, programsLeft } from '../three-kit/program-prime.ts';
import { checkShaders } from '../three-kit/shader-checks.ts';
import type { TextureStrips } from '../three-kit/strip-upload.ts';
import { stripUpload } from '../three-kit/strip-upload.ts';
import type { DrawnScene } from '../perf/perf-start.ts';
import { protectRestoredContext } from './gpu-context.ts';
import type { GpuBacklog, GpuQueue } from './gpu-fence.ts';
import { createGpuQueue } from './gpu-fence.ts';
import { nextPoseTick } from '../three-kit/pose-once.ts';
import type { SteadyShadows } from '../three-kit/steady-shadows.ts';
import { createSteadyShadows } from '../three-kit/steady-shadows.ts';
import type { CanvasScale } from './canvas-scale.ts';
import { createCanvasScale } from './canvas-scale.ts';
import type { SeenShadows } from '../three-kit/seen-shadows.ts';
import { seenShadows } from '../three-kit/seen-shadows.ts';
import type { ShadowOnly } from '../three-kit/shadow-only.ts';
import { shadowOnly } from '../three-kit/shadow-only.ts';
import { quietLamps } from '../three-kit/quiet-lamps.ts';
import { unseenMaterial } from './shadow-caster.ts';
import { drawSeenCells } from './still-cells.ts';
import { glsl } from './glsl.ts';

export const STAGE = {
  exposure: 1.22,
  flashBackground: 0x4a5f82,
  stormOffsetX: -16,
  stormOffsetY: 24,
  stormOffsetZ: 10,
  shadowSize: 2048,
  shadowExtent: 30,
  shadowFar: 90,
  heroColor: 0xe9e4dc,
  heroToward: 2.4,
  bloomStrength: 0.36,
  bloomRadius: 0.56,
  bloomThreshold: 1.25,
  bloomScale: 0.75,
  bloomMaxWidth: 1920,
  shadowSoftness: 2.25,
  samples: 4,
  flashSky: 7,
  flashStorm: 6,
  flashExposure: 0.55,
  flashFogNear: 50,
  flashFogFar: 200,
  rimStrength: 0.28,
  rimMost: 0.15,
  rimFlash: 0.6,
  rimFalloff: 4,
  flashCool: 0xb3b6ff,
  flashWarm: 0xffe0c2,
  flashWarmth: 0.45,
  flashDip: 0.1,
  flashSheetSky: 0.6,
  flashSwing: 34,
} as const;

export const TONE = {
  shoulder: 0.045,
} as const;

export function toneShader(): string {
  return [
    'vec3 CustomToneMapping( vec3 color ) {',
    '  float peak = max( 0.0, max( color.r, max( color.g, color.b ) ) );',
    `  return ACESFilmicToneMapping( color / ( 1.0 + ${glsl(TONE.shoulder)} * peak ) );`,
    '}',
  ].join('\n');
}

const PASSTHROUGH: string = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
export function installTone(): void {
  const chunk: string = ShaderChunk.tonemapping_pars_fragment;
  const tone: string = toneShader();
  if (chunk.includes(tone)) return;
  if (!chunk.includes(PASSTHROUGH)) throw new Error('The tone-mapping chunk has no passthrough CustomToneMapping to replace; the tone curve cannot be installed');
  ShaderChunk.tonemapping_pars_fragment = chunk.replace(PASSTHROUGH, tone);
}

installTone();
installDarkLightSkip();
installPointLightLoop();
installLitLampsFirst();
installPackedLamps();
installSafeNormals();

export function rimFor(ambience: ZoneAmbience): Color {
  const background: Color = new Color(ambience.background);
  const darkness: number = 1 - Math.min(1, Math.max(0, background.r * 0.2126 + background.g * 0.7152 + background.b * 0.0722));
  return new Color(ambience.keyColor).multiplyScalar(Math.min(STAGE.rimMost, ambience.keyIntensity * STAGE.rimStrength * Math.pow(darkness, STAGE.rimFalloff)));
}

export interface Stage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly sceneSamples: number;
  setAmbience(ambience: ZoneAmbience): void;
  setHeroLight(light: ZoneHeroLight): void;
  setOpeningEdgeAntialias(amount: number): void;
  follow(x: number, z: number, floor: number, dt: number): void;
  pushFog(by: number): void;
  setFlash(light: SkyFlash): void;
  applyGraphics(preset: GraphicsPreset, display?: Display): void;
  graphicsInfo(): string;
  resize(): void;
  readonly pixelRatio: number;
  wholeCanvas(): void;
  render(submit?: 'flush' | 'present'): void;
  lookKey(next: GraphicsPreset, display?: Display): string;
  inLook<T>(next: GraphicsPreset, display: Display, work: () => T): T;
  compileLook(next: GraphicsPreset, display?: Display): Promise<void>;
  readonly gpu: GpuQueue;
  gpuQueued(backlog?: GpuBacklog): number;
  applyQuality(tier: QualityTier): void;
  setRenderScale(scale: number): void;
  drawnScene(): DrawnScene;
  sceneSize(out: Vector2): Vector2;
  compileAsync(target: Object3D, viewer: Camera): Promise<Object3D>;
  drawOnce(target: Object3D, viewer: Camera): void;
  initTexture(texture: Texture): void;
  readonly linking: Linking | null;
  readonly primeNext: () => boolean;
  readonly shadersLeft: () => ProgramsLeft;
  readonly drawnWith: DrawnPrograms;
  strips(texture: Texture): TextureStrips | null;
  readonly maxTextureSize: number;
  compileFrame(): Promise<void>;
  setFinish(pass: Pass | null): void;
  setTear(pass: Pass | null): void;
}

function isScene(object: Object3D): object is Scene {
  return object instanceof Scene;
}

function startInto<T>(renderer: WebGLRenderer, target: WebGLRenderTarget | null, start: () => T): T {
  const previous: WebGLRenderTarget | null = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    return start();
  } finally {
    renderer.setRenderTarget(previous);
  }
}

function stormLight(casts: boolean): DirectionalLight {
  const storm: DirectionalLight = new DirectionalLight(0xffffff, 0);
  storm.castShadow = casts;
  storm.shadow.camera.left = -STAGE.shadowExtent;
  storm.shadow.camera.right = STAGE.shadowExtent;
  storm.shadow.camera.top = STAGE.shadowExtent;
  storm.shadow.camera.bottom = -STAGE.shadowExtent;
  storm.shadow.camera.near = 1;
  storm.shadow.camera.far = STAGE.shadowFar;
  storm.shadow.bias = -0.0006;
  storm.shadow.normalBias = 0.04;
  storm.shadow.radius = STAGE.shadowSoftness;
  return storm;
}

export function createStage(canvas: HTMLCanvasElement, initial: QualityTier, startup: Display = AUTO_DISPLAY): Stage {
  let tier: QualityTier = initial;
  const timers: Timers = createBrowserTimers();
  const renderer: WebGLRenderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  checkShaders(renderer, import.meta.env.DEV);
  canvas.addEventListener('webglcontextrestored', resetWarmupCaches);
  GPU.hold((): void => renderer.forceContextLoss());
  const steadyShadows: SteadyShadows = createSteadyShadows();
  renderer.setPixelRatio(pixelRatioFor(tier, window.devicePixelRatio, canvas.clientWidth, canvas.clientHeight));
  const sized: CanvasScale = createCanvasScale(renderer);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = STAGE.exposure;
  renderer.shadowMap.enabled = tier.shadows;
  renderer.shadowMap.type = PCFShadowMap;

  const context: WebGLRenderingContext | WebGL2RenderingContext = renderer.getContext();
  if (context instanceof WebGL2RenderingContext) protectRestoredContext(context);
  const linking: Linking | null = context instanceof WebGL2RenderingContext ? installLinkReady(context) : null;
  if (linking !== null) askAnisotropyLimit(renderer);
  const gpu: GpuQueue = createGpuQueue(context instanceof WebGL2RenderingContext ? context : null);
  const scene: Scene = new Scene();
  const background: Color = new Color(0x000000);
  const flashBackground: Color = new Color(STAGE.flashBackground);
  const flashCool: Color = new Color(STAGE.flashCool);
  const flashWarm: Color = new Color(STAGE.flashWarm);
  const keyColor: Color = new Color(0xffffff);
  const skyColor: Color = new Color(0xffffff);
  const flashTint: Color = new Color(0xffffff);
  let swing: number = 0;
  let swingX: number = 0;
  let swingZ: number = 0;

  const placeStorm = (): void => {
    storm.position.set(storm.target.position.x + STAGE.stormOffsetX + (swingX - STAGE.stormOffsetX) * swing, storm.target.position.y + STAGE.stormOffsetY, storm.target.position.z + STAGE.stormOffsetZ + (swingZ - STAGE.stormOffsetZ) * swing);
  };
  const shownBackground: Color = background.clone();
  const fog: Fog = new Fog(background, 1, 2);
  scene.background = shownBackground;
  scene.fog = fog;
  steadyShadows.watch(scene, (): boolean => renderer.shadowMap.enabled);
  let pixelRatioCap: number = tier.maxPixelRatio;
  let preset: GraphicsPreset = { pixelRatioCap: tier.maxPixelRatio, shadows: true, samples: STAGE.samples, shadowSize: STAGE.shadowSize, bloom: true, lights: tier.zoneLights, effectsDensity: 1, mist: 'full', bystanders: 'full', bodies: 'pieces', reflections: 'world' };
  let skyIntensity: number = 0;
  let keyIntensity: number = 0;
  let fogNear: number = 1;
  let fogFar: number = 2;
  let fogPush: number = 0;
  const rimBase: Color = new Color(0x000000);
  const edgeBase: Color = new Color(0x000000);
  const camera: PerspectiveCamera = new PerspectiveCamera(30, 1, 1, 220);
  setLampCamera(scene, camera);
  camera.layers.enable(RAIN_MIRROR.unreflectedLayer);
  const heroAt: Vector2 = new Vector2();
  let heroFloor: number = 0;
  const drawing: Vector2 = new Vector2();
  let drawnAt: number | null = null;

  const sky: HemisphereLight = new HemisphereLight(0xffffff, 0x000000, 0);
  scene.add(sky);

  const storm: DirectionalLight = stormLight(tier.shadows);
  const seen: SeenShadows = seenShadows(storm);
  const casters: ShadowOnly = shadowOnly(renderer.shadowMap, unseenMaterial());
  scene.add(storm);
  scene.add(storm.target);

  const heroStrength: Spring = { value: DEFAULT_HERO_LIGHT.strength, velocity: 0, target: DEFAULT_HERO_LIGHT.strength };
  const heroRadius: Spring = { value: DEFAULT_HERO_LIGHT.radius, velocity: 0, target: DEFAULT_HERO_LIGHT.radius };
  const heroHeight: Spring = { value: DEFAULT_HERO_LIGHT.height, velocity: 0, target: DEFAULT_HERO_LIGHT.height };
  const heroFalloff: Spring = { value: DEFAULT_HERO_LIGHT.falloff, velocity: 0, target: DEFAULT_HERO_LIGHT.falloff };
  const hero: PointLight = new PointLight(STAGE.heroColor, heroStrength.value, heroRadius.value, heroFalloff.value);
  scene.add(hero);

  const formats = (format: number): number[] => {
    if (!(context instanceof WebGL2RenderingContext)) return [];
    const values: unknown = context.getInternalformatParameter(context.RENDERBUFFER, format, context.SAMPLES);
    return values instanceof Int32Array ? Array.from(values) : [];
  };
  const depthSamples: number[] = formats(WebGL2RenderingContext.DEPTH_COMPONENT24);
  const available: number[] = formats(WebGL2RenderingContext.RGBA16F).filter((count: number): boolean => depthSamples.includes(count));
  const chosenSamples: number = supportedSamples(startup.samples, STAGE.samples, available);
  const samplesFor = (wanted: GraphicsPreset): number => startup.samples === 'auto' ? Math.min(chosenSamples, tier.msaaSamples, supportedSamples('auto', wanted.samples, available)) : chosenSamples;
  const msaaSamples = (): number => samplesFor(preset);
  let display: Display = startup;
  let temporal: TemporalPass | null = null;
  const lookFor = (wanted: GraphicsPreset, options: Display): DrawnLook => {
    const samples: number = samplesFor(wanted);
    return {
      shadows: (tier.shadows || options.shadows !== 'auto') && wanted.shadows,
      bloom: (tier.bloom || options.bloom !== 'auto') && wanted.bloom,
      samples,
      filter: options.filter === 'auto' ? (samples === 0 ? 'fxaa' : 'off') : options.filter,
    };
  };
  let builtFilter: Display['filter'] = lookFor(preset, display).filter;
  const primer: WebGLRenderTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: msaaSamples() });
  let composer: EffectComposer | null = null;
  let spare: EffectComposer | null = null;
  let spareUsed: boolean = false;
  let aheadSamples: number | null = null;
  let sceneTarget: WebGLRenderTarget | null = null;
  let finish: Pass | null = null;
  let builtBloom: boolean = false;
  let builtFinish: Pass | null = null;
  let tear: Pass | null = null;
  let builtTear: Pass | null = null;
  const openingEdge: OpeningEdgeAntialias = createOpeningEdgeAntialias();
  const grade: GradeUniforms = createGradeUniforms();
  const haze: Haze = createHaze();
  let zoneExposure: number = 1;
  const startedAt: number = performance.now();

  const passes: FramePassBuilder = createFramePasses({ renderer, scene, camera, haze, grade, openingEdge, tuning: STAGE });

  const dropSpare = (): void => {
    if (spare !== null) disposePasses(spare, []);
    spare = null;
    spareUsed = false;
  };

  const resize = (): void => {
    const width: number = canvas.clientWidth;
    const height: number = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const automatic: number = Math.min(pixelRatioCap, pixelRatioFor(tier, window.devicePixelRatio, width, height));
    const ratio: number = displayRatio(display.resolution, automatic, window.devicePixelRatio);
    sized.fit(Math.min(ratio, renderer.capabilities.maxTextureSize / Math.max(width, height)), width, height);
    if (composer !== null && sceneTarget !== null) sizePasses(composer, sceneTarget, width, height, sized.drawn);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  let texel: number = (STAGE.shadowExtent * 2) / STAGE.shadowSize;

  const apply = (): void => {
    const look: DrawnLook = lookFor(preset, display);
    const { shadows, bloom }: DrawnLook = look;
    const shadowSize: number = display.shadows === 'auto' ? Math.min(tier.shadowSize, preset.shadowSize) : preset.shadowSize;
    pixelRatioCap = preset.pixelRatioCap;
    renderer.shadowMap.enabled = shadows;
    storm.castShadow = shadows;
    castBodyShadows(shadows);
    drawBystanders(preset.bystanders);
    drawBodies(bodiesFor(preset.bodies, look.samples));
    drawReflections(preset.reflections);
    leanBodyShadows(shadows ? null : { x: STAGE.stormOffsetX, z: STAGE.stormOffsetZ });
    if (storm.shadow.mapSize.x !== shadowSize) {
      storm.shadow.map?.dispose();
      storm.shadow.map = null;
      storm.shadow.mapSize.set(shadowSize, shadowSize);
    }
    texel = (STAGE.shadowExtent * 2) / shadowSize;
    if (composer !== null && (builtFilter !== look.filter || bloom !== builtBloom || finish !== builtFinish || tear !== builtTear || sceneTarget?.samples !== look.samples)) {
      disposePasses(composer, [builtFinish, builtTear]);
      composer = null;
    }
    builtFilter = look.filter;
    builtBloom = bloom;
    builtFinish = finish;
    builtTear = tear;
    if (composer === null) {
      setPatchSamples(look.samples);
      const built: FramePasses = passes.build(look, finish, tear);
      composer = built.composer;
      sceneTarget = built.target;
      temporal = built.temporal;
    }
    spareUsed = spare !== null;
    resize();
  };
  apply();
  sized.forScene();

  return {
    renderer,
    scene,
    camera,
    get sceneSamples(): number { return msaaSamples(); },
    setAmbience(ambience: ZoneAmbience): void {
      background.set(ambience.background);
      shownBackground.copy(background);
      fog.color.copy(background);
      fogNear = ambience.fogNear;
      fogFar = ambience.fogFar;
      fog.near = fogNear + fogPush;
      fog.far = fogFar + fogPush;
      sky.color.set(ambience.skyColor);
      sky.groundColor.set(ambience.groundColor);
      storm.color.set(ambience.keyColor);
      keyColor.copy(storm.color);
      skyColor.copy(sky.color);
      skyIntensity = ambience.skyIntensity;
      keyIntensity = ambience.keyIntensity;
      sky.intensity = skyIntensity;
      storm.intensity = keyIntensity;
      rimBase.copy(rimFor(ambience));
      RIM_LIGHT.value.copy(rimBase);
      edgeBase.copy(moonEdgeFor(ambience));
      MOON_EDGE.value.copy(edgeBase);
      applyGrade(grade, ambience.grade);
      zoneExposure = ambience.grade.exposure;
      renderer.toneMappingExposure = STAGE.exposure * zoneExposure;
      haze.setZone(ambience.haze);
    },
    setHeroLight(light: ZoneHeroLight): void {
      springTo(heroStrength, light.strength);
      springTo(heroRadius, light.radius);
      springTo(heroHeight, light.height);
      springTo(heroFalloff, light.falloff);
    },
    setOpeningEdgeAntialias(amount: number): void {
      openingEdge.show(amount);
    },
    follow(x: number, z: number, floor: number, dt: number): void {
      const snappedX: number = Math.round(x / texel) * texel;
      const snappedZ: number = Math.round(z / texel) * texel;
      storm.target.position.set(snappedX, floor, snappedZ);
      placeStorm();
      stepSpring(heroStrength, dt);
      stepSpring(heroRadius, dt);
      stepSpring(heroHeight, dt);
      stepSpring(heroFalloff, dt);
      hero.decay = Math.max(0, heroFalloff.value);
      hero.intensity = Math.max(0, heroStrength.value);
      hero.distance = Math.max(0, heroRadius.value);
      hero.position.set(x + STAGE.heroToward * Math.SQRT1_2, floor + heroHeight.value, z + STAGE.heroToward * Math.SQRT1_2);
      dullGlintOf(hero);
      heroAt.set(x, z);
      heroFloor = floor;
      haze.follow(x, z, floor);
    },
    pushFog(by: number): void {
      fogPush = Math.max(0, by);
    },
    setFlash(light: SkyFlash): void {
      const amount: number = light.amount;
      const aimed: number = amount * (1 - light.sheet);
      flashTint.copy(flashWarm).lerp(flashCool, light.cool);
      sky.color.copy(skyColor).lerp(flashTint, Math.min(1, amount));
      storm.color.copy(keyColor).lerp(flashTint, Math.min(1, aimed) * (light.cool + (1 - light.cool) * STAGE.flashWarmth));
      sky.intensity = skyIntensity + STAGE.flashSky * amount * (1 - (1 - STAGE.flashSheetSky) * light.sheet);
      storm.intensity = keyIntensity + STAGE.flashStorm * aimed;
      swing = Math.min(1, aimed * 2);
      swingX = light.dirX * STAGE.flashSwing;
      swingZ = light.dirZ * STAGE.flashSwing;
      placeStorm();
      shownBackground.copy(background).lerp(flashBackground, amount);
      fog.near = fogPush + fogNear + (Math.max(fogNear, STAGE.flashFogNear) - fogNear) * amount;
      fog.far = fogPush + fogFar + (Math.max(fogFar, STAGE.flashFogFar) - fogFar) * amount;
      renderer.toneMappingExposure = STAGE.exposure * zoneExposure * (1 + STAGE.flashExposure * amount - STAGE.flashDip * light.dip);
      haze.setFlash(flashBackground, amount);
      RIM_LIGHT.value.copy(rimBase).multiplyScalar(1 + STAGE.rimFlash * amount);
      MOON_EDGE.value.copy(edgeBase);
    },
    graphicsInfo(): string {
      const samples: number = msaaSamples();
      const aa: string = samples > 0 ? `MSAA ${samples}×` : '';
      const post: string = builtFilter === 'off' ? '' : builtFilter.toUpperCase();
      const modes: string = [aa, post].filter(Boolean).join(' + ');
      return `${Math.floor(sceneTarget?.width ?? 0)}×${Math.floor(sceneTarget?.height ?? 0)} · ${modes === '' ? 'AA off' : modes}`;
    },
    applyGraphics(next: GraphicsPreset, options: Display = AUTO_DISPLAY): void {
      display = options;
      if (display.resolution !== 'auto') sized.scaleTo(1);
      preset = next;
      apply();
    },
    lookKey(next: GraphicsPreset, options: Display = AUTO_DISPLAY): string {
      const { shadows, bloom, samples, filter }: DrawnLook = lookFor(next, options);
      return [shadows, bloom, samples, filter].join('|');
    },
    inLook<T>(next: GraphicsPreset, options: Display, work: () => T): T {
      const mapped: boolean = renderer.shadowMap.enabled;
      const cast: boolean = storm.castShadow;
      const bodies: BodyDraws = bodyDraws();
      const { shadows, samples }: DrawnLook = lookFor(next, options);
      aheadSamples = samples;
      drawBodies(bodiesFor(next.bodies, samples));
      renderer.shadowMap.enabled = shadows;
      storm.castShadow = shadows;
      try {
        return work();
      } finally {
        aheadSamples = null;
        renderer.shadowMap.enabled = mapped;
        storm.castShadow = cast;
        drawBodies(bodies);
      }
    },
    compileLook(next: GraphicsPreset, options: Display = AUTO_DISPLAY): Promise<void> {
      dropSpare();
      spare = passes.build(lookFor(next, options), null, null).composer;
      return passes.compile(spare);
    },
    resize,
    get pixelRatio(): number { return sized.whole; },
    wholeCanvas: (): void => sized.forLobby(),
    applyQuality(next: QualityTier): void {
      tier = next;
      apply();
    },
    setRenderScale(scale: number): void {
      if (display.resolution !== 'auto' || !sized.scaleTo(scale) || composer === null || sceneTarget === null) return;
      sizePasses(composer, sceneTarget, sized.width, sized.height, sized.drawn);
    },
    drawnScene(): DrawnScene {
      const { width, height }: { readonly width: number; readonly height: number } = sceneTarget ?? canvas;
      return { width: Math.floor(width), height: Math.floor(height), pixelRatio: sized.drawn };
    },
    sceneSize(out: Vector2): Vector2 {
      if (composer === null || sceneTarget === null) return renderer.getDrawingBufferSize(out);
      return out.set(sceneTarget.width, sceneTarget.height);
    },
    setFinish(pass: Pass | null): void {
      if (pass === finish) return;
      finish = pass;
      apply();
    },
    setTear(pass: Pass | null): void {
      if (pass === tear) return;
      tear = pass;
      apply();
    },
    render(submit: 'flush' | 'present' = 'flush'): void {
      nextPoseTick();
      sized.forScene();
      if (composer === null || sceneTarget === null) renderer.getDrawingBufferSize(drawing);
      else drawing.set(sceneTarget.width, sceneTarget.height);
      const now: number = performance.now();
      const dt: number = drawnAt === null ? 0 : (now - drawnAt) / 1000;
      aimFade(camera.position, dt);
      drawnAt = now;
      if (renderer.shadowMap.enabled) steadyShadows.sweep(scene);
      haze.frame(camera, sceneTarget?.depthTexture ?? null, (now - startedAt) / 1000, scene);
      drawSeenCells(camera, storm, (): void => {
        aimCutaway(camera, { x: heroAt.x, z: heroAt.y, floor: heroFloor }, drawing.x, drawing.y, dt);
        seen.during(camera, (): void => casters.during((): void => {
          if (composer === null) renderer.render(scene, camera);
          else if (temporal === null) composer.render();
          else {
            temporal.begin(camera, now);
            try {
              composer.render();
            } finally {
              temporal.restore(camera);
            }
          }
        }));
      }, mirrorSight(scene));
      quietLamps(renderer, scene);
      if (spareUsed) dropSpare();
      gpu.mark(submit);
      if (!tier.releaseOtherZones) holdPrograms(renderer);
    },
    gpu,
    gpuQueued(backlog?: GpuBacklog): number {
      return gpu.waiting(backlog);
    },
    compileAsync(target: Object3D, viewer: Camera): Promise<Object3D> {
      steadyShadows.steady(target);
      const lit: Scene = isScene(target) ? target : scene;
      const compile = (): Promise<Object3D> => compileUntilReady(renderer, target, viewer, lit, timers);
      return startInto(renderer, composer === null ? null : composer.readBuffer, (): Promise<Object3D> => compileWithShadows(target, lit, renderer.shadowMap.enabled && storm.castShadow, compile));
    },
    drawOnce(target: Object3D, viewer: Camera): void {
      const previous: WebGLRenderTarget | null = renderer.getRenderTarget();
      const samples: number = aheadSamples ?? msaaSamples();
      if (primer.samples !== samples) {
        primer.dispose();
        primer.samples = samples;
      }
      renderer.setRenderTarget(primer);
      steadyShadows.steady(target);
      try {
        unsorted(renderer, (): void => renderer.render(target, viewer));
      } finally {
        renderer.setRenderTarget(previous);
      }
      gpu.mark();
    },
    initTexture(texture: Texture): void {
      renderer.initTexture(texture);
    },
    linking,
    primeNext: (): boolean => (linking === null ? primeNextProgram(renderer) : primeReadyPrograms(renderer)),
    shadersLeft: (): ProgramsLeft => programsLeft(renderer),
    drawnWith: createDrawnPrograms(renderer),
    strips(texture: Texture): TextureStrips | null {
      return stripUpload(renderer, texture);
    },
    maxTextureSize: renderer.capabilities.maxTextureSize,
    compileFrame(): Promise<void> {
      return composer === null ? Promise.resolve() : passes.compile(composer);
    },
  };
}
