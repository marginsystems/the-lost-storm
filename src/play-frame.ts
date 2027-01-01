import type { Color } from 'three';
import { insideAwakeMoment } from '../sim/world/moments.ts';
import { stepWorld } from '../sim/world/step.ts';
import { drawPosedSkins } from './render/skin-sight.ts';
import { LIVE_ZONE } from './backend/live-protocol.ts';
import { chartTime, studyFrame, whileStudying, type ChartTime } from './chart-time.ts';
import type { Command, World, WorldEvent } from '../sim/world/types.ts';
import type { BreakState, FrameGate, FrameState, SceneDraw } from './frame-gate.ts';
import { createSceneDraw, frameGate, sparesFrame, stoppedAtBreak } from './frame-gate.ts';
import { FRAME_LOOP } from './frame-loop.ts';
import { element } from './dom-element.ts';
import type { FramePace } from './frame-pace.ts';
import { createFramePace } from './frame-pace.ts';
import type { GameAudio } from './game-audio.ts';
import type { GameServices } from './game-services.ts';
import { HOST } from './host.ts';
import type { HurtEdge } from './hurt-edge.ts';
import { ENTRANCES } from './hud/entrances.ts';
import { createHurtEdge } from './hurt-edge.ts';
import type { Input } from './input.ts';
import type { Mobile } from './mobile/mobile.ts';
import type { QualityTier } from './mobile/quality.ts';
import type { PartingView } from './parting-view.ts';
import { createPartingView, partingGate, worldMoves } from './parting-view.ts';
import type { PlayEvents } from './play-events.ts';
import type { PlayExtras } from './play-extras.ts';
import type { PlayHud } from './play-hud.ts';
import type { PlayScene } from './play-scene.ts';
import type { PlaySession } from './play-session.ts';
import type { PortalSdk } from './portal-sdk.ts';
import type { Actors } from './render/actors.ts';
import type { FigureGauge } from './render/figure-gauge.ts';
import { framePressure, type FramePressure } from './frame-pressure.ts';
import { catchFires } from './render/fires-catch.ts';
import { horizons } from './render/horizons.ts';
import { watchSize } from './render/element-size.ts';
import { CENTRED, encounterFrame } from './render/encounter-frame.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import { WORN_LIGHT } from './render/worn-light.ts';
import type { LootView } from './render/loot-view.ts';
import { cutawayCompany, setCutawayCompany } from './render/prop-cutaway.ts';
import type { Stage } from './render/stage.ts';
import { standLift } from './render/terrain-lift.ts';
import type { FlameSite } from './render/torch-flames.ts';
import type { RoadLead } from './road-lead.ts';
import { createRoadLead } from './road-lead.ts';
import { createRoadSight } from './road-sight.ts';
import type { SaveKeeper } from './save-keeper.ts';
import type { TitleBoot } from './title-boot.ts';
import type { Tracker } from './track/track-start.ts';
import type { BuiltZone } from './transition.ts';
import { veilColour } from './transition.ts';
import type { HurtVignette } from './vignette-hurt.ts';
import type { GroundSpot } from './watch/duel-frame.ts';
import type { Watching } from './watch/replay-watch.ts';
import { watchCaption, watchTicks } from './watch/replay-watch.ts';
import type { WatchCaption } from './watch/watch-caption.ts';
import { changedZone, worldTicks } from './world-ticks.ts';
import type { ZoneStage } from './zone-stage.ts';
import type { ZoneTravel } from './zone-travel.ts';

const PLAY_FRAME = {
  maxSeconds: 0.1,
} as const;

export interface PlayFrameParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly sound: GameAudio;
  readonly session: PlaySession;
  readonly scene: PlayScene;
  readonly play: PlayHud;
  readonly extras: PlayExtras;
  readonly events: PlayEvents;
  readonly travel: ZoneTravel;
  readonly saves: SaveKeeper;
  readonly world: World;
  readonly stage: Stage;
  readonly camera: IsoCamera;
  readonly zones: ZoneStage;
  readonly loot: LootView;
  readonly queue: Command[];
  readonly input: Input;
  readonly touch: Mobile;
  readonly portal: PortalSdk;
  readonly tracker: Tracker;
  readonly hurtVignette: HurtVignette;
  readonly watching: Watching | null;
  readonly caption: () => WatchCaption | null;
  readonly figure: () => FigureGauge;
  readonly replaced: () => boolean;
  readonly stepped: () => void;
}

export interface PlayFrame {
  readonly frame: (now: number, firstFallback: boolean) => void;
  readonly resume: () => void;
}

interface FrameTime {
  readonly firstFallback: boolean;
  readonly now: number;
  readonly began: number;
  readonly seconds: number;
  readonly interval: number;
  readonly dt: number;
  readonly worldDt: number;
  gpuQueued: number;
}

function stopState({ session, travel, touch, play, replaced }: PlayFrameParts): BreakState {
  return {
    playing: session.playing,
    blocking: travel.transition.blocking,
    lost: touch.lost || replaced(),
    menuOpen: play.pauseMenu.isOpen,
    covered: session.lobbyOpen,
  };
}

function gateFor(parts: PlayFrameParts, gpuQueued: number, parting: boolean): FrameGate {
  const state: FrameState = {
    ...stopState(parts),
    hidden: (HOST.pauseWhenHidden && document.hidden) || parts.portal.paused(),
    presenting: parts.travel.transition.presenting,
    gpuQueued,
  };
  return partingGate(frameGate(state), parting && !state.hidden && !state.lost);
}

function collectCommands({ input, touch, queue, tracker, watching }: PlayFrameParts, gate: FrameGate, dt: number, paused: boolean): void {
  if (!gate.collect) return;
  const touchCommands: Command[] = touch.collect(dt);
  const collected: Command[] = [...input.collect(dt), ...touchCommands];
  if (!gate.queue || watching !== null) return;
  const accepted: Command[] = paused ? collected.filter(whileStudying) : collected;
  queue.push(...accepted);
  for (const command of accepted) tracker.command(command);
}

function stepFrame(parts: PlayFrameParts, worldDt: number): readonly WorldEvent[] {
  const { services, play, extras, world, queue, watching } = parts;
  const { gameSettings, steerPorter } = services;
  const { hideout } = play;
  const { rivalPlay } = extras;
  if (watching !== null) {
    const watched: readonly WorldEvent[] = watchTicks(watching, worldDt);
    parts.caption()?.show(watchCaption(watching));
    return watched;
  }
  if (hideout?.copy.drives() === true) return hideout.copy.step(world, queue);
  return worldTicks(worldDt, (step: number): readonly WorldEvent[] => {
    const commands: Command[] = [...queue.splice(0, queue.length), ...(rivalPlay?.commands(step) ?? [])];
    const stepped: WorldEvent[] = stepWorld(world, commands, step, { now: Date.now(), loot: gameSettings.get().loot, steerPorter });
    rivalPlay?.heard(stepped);
    return stepped;
  });
}

function routeEvents(parts: PlayFrameParts, happened: readonly WorldEvent[], gate: FrameGate, dt: number): void {
  const { services, play, extras, events, travel, saves, session, world, portal, watching } = parts;
  const { hideout, hud } = play;
  extras.debug.record(happened);
  hideout?.frame(dt, session.playing, world, gate.present, happened);
  if (watching === null && hideout?.copy.remote() !== true && services.minter?.pump(world) === true) saves.hurry();
  if (!changedZone(happened)) {
    events.present(happened);
    return;
  }
  if (watching === null) void portal.adBreak?.('travel');
  saves.hold(true);
  travel.transition.begin(
    (): Promise<BuiltZone> => travel.showZone(happened),
    veilColour(services.content.zones, happened),
    (): void => {
      parts.camera.arrive();
      catchFires();
      hud.handleEvents(happened);
    },
  );
}

function cutsCamera(world: World, events: readonly WorldEvent[]): boolean {
  return events.some((event: WorldEvent): boolean => {
    if (event.type === 'blink') return event.actorId === world.player.id;
    if (event.type === 'player_respawn') return event.hero === world.player.id;
    return event.type === 'portal' && event.stage === 'arrived';
  });
}

function cameBack(world: World, events: readonly WorldEvent[]): boolean {
  return world.zone.duel === null && !changedZone(events) && events.some((event: WorldEvent): boolean => event.type === 'player_respawn' && event.hero === world.player.id);
}

export interface ActorFrame {
  readonly dt: number;
  readonly actorDt: number;
  readonly aim: GroundSpot;
  readonly hoveredId: number | null;
  readonly fxWorld: World;
}

export function syncActorsInView(camera: IsoCamera, actors: Pick<Actors, 'sync'>, world: World, happened: readonly WorldEvent[], frame: ActorFrame): void {
  const { dt, aim } = frame;
  const { zone, player } = world;
  const lift: number = standLift(zone, world.content.props, aim.x, aim.z);
  const follow = cutsCamera(world, happened) ? 'step' : 'motion';
  camera.fall(!player.alive && zone.duel === null);
  if (cameBack(world, happened)) {
    camera.snap(aim.x, aim.z, lift);
    camera.arrive();
  }
  const room = aim === player.pos && player.alive && zone.duel === null ? encounterFrame(player.pos, world.monsters) : CENTRED;
  camera.update(dt, aim.x, aim.z, lift, aim === player.pos ? follow : 'framing', horizons(zone).length > 0, room);
  actors.sync(frame.actorDt, world, frame.hoveredId, frame.fxWorld);
}

function aimCamera(parts: PlayFrameParts, time: FrameTime, happened: readonly WorldEvent[], fxWorld: World, stepping: boolean): void {
  const { extras, scene, travel, world, stage, camera, input, play } = parts;
  const { duelWatch, rivalPlay } = extras;
  const { dt, worldDt } = time;
  const { zone, player } = world;
  const lift = (x: number, z: number): number => standLift(zone, world.content.props, x, z);
  const aim: GroundSpot = duelWatch?.aim(dt) ?? rivalPlay?.aim(dt) ?? player.pos;
  syncActorsInView(camera, scene.actors, world, happened, { dt, actorDt: stepping ? worldDt : 0, aim, hoveredId: input.hoveredId, fxWorld });
  const tint: Color | null = play.hud.hidesHero() ? null : scene.effects.showWorn(scene.actors.takeWorn(world), world);
  if (tint !== null) scene.actors.lightBody(tint, WORN_LIGHT.bodyFlash);
  duelWatch?.show();
  rivalPlay?.show(!travel.transition.blocking);
  scene.effects.update(worldDt, fxWorld);
  scene.ward.update(dt, world);
  stage.follow(aim.x, aim.z, zone.floorHeight + lift(aim.x, aim.z), dt);
  const hero = { x: player.pos.x, z: player.pos.z, floor: 0 };
  const rolling: boolean = aim === player.pos && player.alive && player.action?.skill.vfx.style === 'roll';
  setCutawayCompany(cutawayCompany(hero, world.monsters, (x: number, z: number): number => zone.floorHeight + lift(x, z)), rolling);
}

function drawSurroundings(parts: PlayFrameParts, time: FrameTime): void {
  const { scene, play, extras, sound, world, stage, camera, zones, input } = parts;
  const { weather, rain, effects, actors } = scene;
  const { dt, seconds } = time;
  const { x, z } = world.player.pos;
  weather.update(dt, x, z, play.glitchSettings.get().reduceFlashes);
  rain.update(dt, x, z, weather.flash, zones.view);
  zones.view.update(seconds, dt, world, {
    look: input.look,
    figure: parts.figure().measure(actors.hero(), seconds),
    flash: weather.flash,
    storm: extras.opening.storm,
    wakeAir: extras.opening.wakeAir,
    wind: rain.wind,
  });
  sound.lifePlayback.play(zones.view.takeLifeEvents());
  if (document.hidden || dt <= 0) sound.lifePlayback.stopGate();
  const relit: readonly FlameSite[] | null = zones.relit();
  if (relit !== null) effects.setTorches(relit);
  const kick: number = zones.markers.update(dt, seconds, world);
  if (kick > 0) camera.addTrauma(kick);
  if (!play.hud.coversScene()) play.objectiveMarker.update(dt, seconds, world);
  stage.setFlash(weather.light);
  play.minimap.update(dt);
}

function drawWorld(parts: PlayFrameParts, time: FrameTime, happened: readonly WorldEvent[], stepping: boolean, road: RoadLead): void {
  const { scene, play, extras, world, stage, loot, input } = parts;
  const { hideout, hud, overlays } = play;
  const { opening } = extras;
  const fxWorld: World = hideout?.fxWorld(world) ?? world;
  scene.effects.lootTouched(loot.sync(world, happened, hideout?.drops()));
  road.update(stepping && parts.watching === null && !hud.coversScene() ? time.worldDt : 0, world);
  opening.update(parts.travel.transition.blocking);
  stage.setOpeningEdgeAntialias(opening.wakeAir);
  extras.journalCount?.update();
  aimCamera(parts, time, happened, fxWorld, stepping);
  if (!hud.coversScene()) overlays.update(time.dt, world, input.hoveredId, hideout?.tags(), hideout?.drops(), loot.tossAge);
  drawSurroundings(parts, time);
}

function updateAround(parts: PlayFrameParts, time: FrameTime, gate: FrameGate, presenting: boolean, pressure: FramePressure): void {
  const { boot, sound, session, scene, play, extras, travel, world, portal, tracker } = parts;
  const { dt, worldDt, now, seconds } = time;
  const { transition } = travel;
  sound.audio.setMuffled(insideAwakeMoment(world));
  sound.audio.setHeld(portal.paused());
  sound.updateAudio(dt);
  scene.particles.update(worldDt);
  play.hud.update(dt, transition.blocking ? 'veiled' : 'shown');
  if (transition.blocking && sparesFrame(gate, transition, pressure.read()) && !portal.paused()) play.pictures.primeShaders();
  parts.touch.update();
  play.ladder?.noteLevel(world.player.level);
  if (parts.watching === null) boot.launch.update(world, dt, gate.queue);
  parts.hurtVignette.show(scene.effects.hurt);
  if (presenting) extras.glitches.update(seconds, dt, gate.queue && !transition.blocking ? worldDt : 0);
  portal.gameplay(gate.queue && !session.lobbyOpen, stoppedAtBreak(stopState(parts)));
  tracker.frame(now, session.inWorld && !parts.replaced() && !transition.blocking && document.visibilityState === 'visible');
  if (transition.blocking && transition.presenting) play.hud.rehearse();
}

function renderFrame(parts: PlayFrameParts, time: FrameTime, gate: FrameGate, draw: SceneDraw, pressure: FramePressure): void {
  const { firstFallback } = time;
  const { services, session, scene, play, extras, travel, stage, portal } = parts;
  const { renderScale } = scene;
  const covered: boolean = portal.paused() || session.lobby?.render(time.dt) === true || !gate.draw || play.hud.coversScene();
  const adaptive: boolean = (services.gameSettings.get().graphics.display?.resolution ?? 'auto') === 'auto';
  time.gpuQueued = pressure.read();
  const depth: number = pressure.drawDepth(parts.world.zone.id === LIVE_ZONE && !travel.transition.blocking);
  const deferred: boolean = !covered && !travel.transition.blocking && !draw(time.now, depth, firstFallback, adaptive);
  if (!deferred) play.hud.measureFrame(travel.transition.blocking ? 'veiled' : 'shown');
  extras.perf.frame(time, deferred);
  if (covered) return;
  if (!deferred) {
    extras.perf.beforeRender(time.now);
    const submit = travel.transition.blocking || firstFallback || time.interval >= FRAME_LOOP.fallbackMs ? 'flush' : 'present';
    if (parts.world.zone.id === LIVE_ZONE) drawPosedSkins((): void => stage.render(submit));
    else stage.render(submit);
    extras.perf.afterRender();
  }
  const moved: boolean = renderScale.fit(adaptive ? stage.pixelRatio : 1);
  if (!adaptive) {
    renderScale.hold();
    return;
  }
  const work = { intervalMs: time.interval, workMs: performance.now() - time.began, gpuQueued: time.gpuQueued };
  if ((!travel.transition.blocking && !firstFallback && !document.hidden && renderScale.observe(work)) || moved) stage.setRenderScale(renderScale.scale);
}

export function createPlayFrame(parts: PlayFrameParts): PlayFrame {
  const { boot, sound, scene, play, travel, stage, events } = parts;
  const { quality } = boot.mobile;
  let last: number = performance.now();
  const draw: SceneDraw = createSceneDraw();
  const pressure: FramePressure = framePressure(stage);
  const overlays: HTMLDivElement = element('overlays', HTMLDivElement);
  const standing = (x: number, z: number): number => standLift(parts.world.zone, parts.world.content.props, x, z);
  const road: RoadLead = createRoadLead({
    sees: createRoadSight({ camera: parts.camera, screen: watchSize(overlays), floor: standing }),
    strike: (x: number, z: number): void => scene.effects.strikeRoad(x, z),
    flash: (power: number): void => scene.weather.strike(power),
    trauma: (amount: number): void => parts.camera.addTrauma(amount),
    sound: sound.playRoadBolt,
  });
  const leaving: PartingView = createPartingView();
  const hurtEdge: HurtEdge = createHurtEdge(overlays, parts.camera);
  const pace: FramePace = createFramePace(quality.tier.frameRate);
  quality.subscribe((tier: QualityTier): void => {
    pace.setRate(tier.frameRate);
    scene.renderScale.pace(tier.frameRate);
  });
  const timeAt = (now: number, began: number, firstFallback: boolean): FrameTime => {
    const interval: number = last > 0 ? now - last : 0;
    const seconds: number = now / 1000;
    const dt: number = Math.min(PLAY_FRAME.maxSeconds, Math.max(0, (now - last) / 1000));
    if (last > 0) travel.transition.frame(now - last);
    last = now;
    const inSquare: boolean = parts.world.zone.id === LIVE_ZONE && !travel.transition.blocking;
    const gpuQueued: number = pressure.begin(inSquare);
    return { now, began, seconds, interval, dt, worldDt: dt * events.scale(seconds), gpuQueued, firstFallback };
  };
  return {
    frame(now: number, firstFallback: boolean): void {
      if (!pace.due(now)) return;
      const began: number = performance.now();
      const time: FrameTime = timeAt(now, began, firstFallback);
      const parting: boolean = leaving.step(parts.session.playing, parts.session.covering);
      const gate: FrameGate = gateFor(parts, time.gpuQueued, parting);
      if (gate.present && !play.hud.coversScene()) {
        play.overlays.readHud(time.dt);
        play.objectiveMarker.readHud(time.dt);
      }
      ENTRANCES.settle();
      const watch = play.hud.studyWatch();
      const shared: boolean = play.hideout !== null && (play.hideout.copy.drives() || parts.world.zone.id === LIVE_ZONE);
      const chart: ChartTime = chartTime(watch !== null, parts.world, shared, parts.watching !== null);
      const paused: boolean = chart === 'paused';
      collectCommands(parts, gate, time.dt, paused);
      let happened: readonly WorldEvent[] = [];
      if (gate.step && paused) {
        happened = studyFrame(parts.world, parts.queue);
      } else if (gate.step) happened = stepFrame(parts, time.worldDt);
      routeEvents(parts, happened, gate, time.dt);
      const presenting: boolean = gate.present && travel.transition.presenting;
      if (presenting && !paused) {
        drawWorld(parts, time, happened, worldMoves(gate, parting), road);
        if (chart === 'closed') hurtEdge.show(happened, parts.world, play.glitchSettings.get().reduceFlashes);
      } else sound.lifePlayback.stopGate();
      watch?.show(chart, parts.world, happened, parts.camera, play.glitchSettings.get().reduceFlashes);
      updateAround(parts, paused ? { ...time, worldDt: 0 } : time, paused ? { ...gate, queue: false } : gate, presenting, pressure);
      renderFrame(parts, time, gate, draw, pressure);
      parts.saves.frame(time.dt);
      if (gate.step) parts.stepped();
      parts.extras.perf.worked(performance.now() - began, time.gpuQueued);
    },
    resume(): void {
      last = performance.now();
    },
  };
}
