import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Object3D, Vector3 } from 'three';
import type { World } from '../sim/world/types.ts';
import type { GameServices } from './game-services.ts';
import type { Actors } from './render/actors.ts';
import { createActors } from './render/actors.ts';
import type { BladeSwings } from './render/blade-swings.ts';
import { createBladeSwings } from './render/blade-swings.ts';
import type { CharacterLibrary, Dresser } from './render/character-loader.ts';
import { createEffects } from './render/effects.ts';
import { GEAR_READY, gearCompiler } from './render/gear-ready.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import { momentEffects } from './render/moment-effects.ts';
import type { FramePacer } from './render/paced-work.ts';
import { browserPacer } from './render/paced-work.ts';
import type { ParticleSystem } from './render/particles.ts';
import { createParticles } from './render/particles.ts';
import type { Rainfall } from './render/rainfall.ts';
import { createRainfall } from './render/rainfall.ts';
import { REFLECTION_RELIEF } from './render/rain-mirror.ts';
import type { RenderScale } from './render/render-scale.ts';
import { createRenderScale } from './render/render-scale.ts';
import { cameraSight } from './render/sight.ts';
import type { Sky } from './render/sky-weather.ts';
import { createSky } from './render/sky-weather.ts';
import type { Stage } from './render/stage.ts';
import { warmUp } from './render/warm-up.ts';
import type { Ward } from './render/ward.ts';
import { createWard } from './render/ward.ts';
import type { TitleBoot } from './title-boot.ts';
import type { ZoneStage } from './zone-stage.ts';

export interface PlaySceneParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly world: World;
  readonly stage: Stage;
  readonly camera: IsoCamera;
  readonly loader: GLTFLoader;
  readonly library: CharacterLibrary;
  readonly propDresser: Dresser;
  readonly zones: ZoneStage;
}

export interface PlayScene {
  readonly particles: ParticleSystem;
  readonly weather: Sky;
  readonly rain: Rainfall;
  readonly applyWeather: (zone: World['zone']) => void;
  readonly renderScale: RenderScale;
  readonly effects: MomentEffects;
  readonly ward: Ward;
  readonly actors: Actors;
}

function effectsFor(parts: PlaySceneParts, particles: ParticleSystem, weather: Sky, blades: BladeSwings, actors: () => Actors): MomentEffects {
  const { boot, services, stage, camera, zones } = parts;
  const drawn = createEffects(
    stage.scene,
    particles,
    camera,
    (power: number): void => weather.pulse(power),
    (): boolean => !services.gameSettings.get().graphics.streakEffects,
    (actorId: number): boolean => blades.drew(actorId),
    (): number => services.gameSettings.preset().effectsDensity,
    (id: number): Vector3 | null => actors().castPalm(id),
    blades.monsters.tip,
    (source: number, target: number): Vector3 | null => actors().bladeImpact(source, target),
  );
  const moments = {
    scene: stage.scene,
    loader: parts.loader,
    content: services.content,
    library: parts.library,
    dresser: parts.propDresser,
    tier: boot.mobile.quality.tier,
    particles,
    sight: cameraSight(stage.camera),
    flash: (power: number): void => weather.strike(power),
    trauma: (amount: number): void => camera.addTrauma(amount),
  };
  const effects: MomentEffects = momentEffects(drawn, moments, stage, stage.camera);
  effects.setTorches(zones.relit() ?? zones.view.flames);
  return effects;
}

export function createPlayScene(parts: PlaySceneParts): PlayScene {
  const { boot, services, world, stage } = parts;
  const { quality } = boot.mobile;
  const particles: ParticleSystem = createParticles(stage.scene);
  const weather: Sky = createSky(stage.scene);
  const rain: Rainfall = createRainfall(stage, quality, services.gameSettings);
  const applyWeather = (zone: World['zone']): void => {
    weather.setLightning(zone.weather.lightning);
    rain.setWeather(zone.weather);
  };
  applyWeather(world.zone);
  const renderScale: RenderScale = createRenderScale(stage.pixelRatio, quality.tier.frameRate, REFLECTION_RELIEF);
  const blades: BladeSwings = createBladeSwings(stage.scene);
  const effects: MomentEffects = effectsFor(parts, particles, weather, blades, (): Actors => actors);
  const ward: Ward = createWard(stage.scene);
  const pacer: FramePacer = browserPacer();
  const actors: Actors = createActors(stage.scene, parts.library, world, stage.sceneSamples > 0, cameraSight(stage.camera), particles, pacer, gearCompiler(stage, stage.camera, stage.scene, { build: pacer, draw: pacer, links: GEAR_READY.linksAtOnce }), (roots: readonly Object3D[]): Promise<void> => warmUp(stage, stage.scene, stage.camera, roots, null, pacer), blades);
  return { particles, weather, rain, applyWeather, renderScale, effects, ward, actors };
}
