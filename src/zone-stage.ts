import type { Object3D, WebGLRenderer } from 'three';
import { Scene } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zoneCharacterNeeds, type CharacterNeeds } from '../sim/wear.ts';
import type { World } from '../sim/world/types.ts';
import { prepareZonesWork } from '../sim/world/zones.ts';
import { keepZones } from '../sim/zone-cache.ts';
import { warnInConsole } from './backend/console-log.ts';
import { sparesData } from './connection.ts';
import type { NextArea } from './next-area.ts';
import { createNextArea } from './next-area.ts';
import { openMistWay } from './mist-crossing.ts';
import { appleTouchDevice } from './mobile/apple-touch.ts';
import type { Quality } from './mobile/quality.ts';
import { areaFiles } from './render/area-files.ts';
import { keepFile } from './render/character-library.ts';
import { zoneAmbience } from './render/cave-mist.ts';
import type { AreaFiles, FetchAhead } from './render/fetch-ahead.ts';
import { createFetchAhead } from './render/fetch-ahead.ts';
import type { LatestPaced, TurnGate } from './render/paced-work.ts';
import { browserPacer, latestPaced, turnGate } from './render/paced-work.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import { createPlaceMarkers, settledMarkers } from './render/place-markers.ts';
import type { Stage } from './render/stage.ts';
import { surfacePath, surfacesWhole } from './render/surfaces.ts';
import type { FlameSite } from './render/torch-flames.ts';
import type { WayLight } from './render/way-light.ts';
import { wayComing } from './render/way-light.ts';
import { areaToRaise, keptZonesOf, nearZonesOf, reachableZonesOf, zonesToHold, zoneSurfaces } from './render/zone-assets.ts';
import type { RaisedView, RaisePace, ZoneView } from './render/zone-view.ts';
import { buildZoneView, preloadZones, raiseZoneView, releaseOtherZones, standZoneView } from './render/zone-view.ts';

export { firstPictures } from './first-pictures.ts';

export interface ZonePartsDeps {
  readonly world: World;
  readonly content: Content;
  readonly loader: GLTFLoader;
  readonly scene: Scene;
  readonly renderer: WebGLRenderer;
  readonly quality: Quality;
  readonly gate: TurnGate;
  readonly nearPrepMs: number;
  readonly inWorld: () => boolean;
}

export interface MarkersAhead {
  readonly root: Object3D;
  readonly markers: PlaceMarkers;
}

export interface ZoneParts {
  readonly build: (replacing?: ZoneDef) => Promise<ZoneView>;
  readonly stand: (raised: RaisedView) => ZoneView;
  readonly next: NextArea;
  readonly place: () => PlaceMarkers;
  readonly placeAhead: (zone: ZoneDef) => MarkersAhead;
  readonly keep: () => void;
  readonly release: () => void;
  readonly preload: (live: () => boolean) => void;
  readonly preloadHere: (live: () => boolean) => void;
  readonly prepare: () => void;
}

export interface ZoneStage {
  readonly view: ZoneView;
  readonly markers: PlaceMarkers;
  readonly clear: () => void;
  readonly raise: () => Promise<void>;
  readonly settled: () => Promise<void>;
  readonly relit: () => readonly FlameSite[] | null;
  readonly wayLight: (world: World) => WayLight | null;
  readonly wayComing: (world: World, exit: string) => boolean;
  readonly preloadNear: () => void;
  readonly preloadHere: () => void;
  readonly raiseNext: (held: () => boolean) => Promise<RaisedView | null>;
  readonly nextFiles: () => Promise<boolean>;
  readonly markersAhead: (zone: ZoneDef) => Promise<readonly Object3D[]>;
  readonly prepareNear: () => void;
}

export function zoneParts(deps: ZonePartsDeps): ZoneParts {
  const { world, content, loader, scene, renderer, quality, gate } = deps;
  const apple: boolean = appleTouchDevice();
  const active = (): boolean => !apple || (deps.inWorld() && (world.zone.kind !== 'void' || openMistWay(world)));
  const paced: LatestPaced = latestPaced(browserPacer(), deps.nearPrepMs);
  const hereGate: TurnGate = turnGate(browserPacer(), deps.nearPrepMs);
  const needsOf = (zone: ZoneDef): CharacterNeeds | undefined => quality.tier.releaseOtherZones ? zoneCharacterNeeds(content, zone, world.player.equipped, world.player.hero, world.porterUntil > world.now ? content.trade.porter.npc : null, world.player.appearance) : undefined;
  const load = (zones: readonly ZoneDef[], turns: TurnGate, live: () => boolean, needs?: CharacterNeeds): void => {
    preloadZones(loader, content, zones, turns, live, needs).catch((error: unknown): void => {
      warnInConsole(`Preloading the next zones failed: ${String(error)}`);
    });
  };
  const fetchAhead: FetchAhead = createFetchAhead({ keep: keepFile, thrifty: (): boolean => sparesData(navigator) });
  const filesOf = (zone: ZoneDef): AreaFiles => (): ReadonlySet<string> => areaFiles(content, zone, surfacePath, needsOf(zone));
  const keptNow = (): Set<ZoneDef> => keptZonesOf(world, quality.tier.releaseOtherZones);
  const heldNow = (): Set<ZoneDef> => zonesToHold(world, quality.tier.releaseOtherZones, quality.tier.raisesNextFrom);
  const pictures = (zone: ZoneDef, needs: CharacterNeeds | undefined = needsOf(zone)): Promise<boolean> => surfacesWhole(zoneSurfaces(content, zone, needs));
  return {
    build: (replacing?: ZoneDef): Promise<ZoneView> => {
      if (quality.tier.releaseOtherZones && replacing !== undefined && replacing !== world.zone) releaseOtherZones(content, heldNow(), [replacing]);
      void pictures(world.zone);
      return buildZoneView(loader, content, world.zone, scene, quality.tier.name, renderer);
    },
    stand: (raised: RaisedView): ZoneView => {
      void pictures(raised.zone);
      return standZoneView(raised, content, scene, quality.tier.name);
    },
    next: createNextArea({
      active,
      here: (): ZoneDef => world.zone,
      next: (): ZoneDef | null => areaToRaise(world, quality.tier.raisesNextFrom),
      fetch: async (zone: ZoneDef, live: () => boolean): Promise<void> => {
        if (apple) void paced(prepareZonesWork(content, reachableZonesOf(world, zone)));
        const needs: CharacterNeeds | undefined = needsOf(zone);
        await preloadZones(loader, content, [zone], gate, live, needs);
        if (live() && !(await pictures(zone, needs))) throw new Error('some of its pictures did not arrive');
      },
      raise: (zone: ZoneDef, pace: RaisePace): Promise<RaisedView> => raiseZoneView(loader, content, zone, quality.tier.name, renderer, pace),
      pacer: browserPacer(),
      warn: warnInConsole,
    }),
    place: (): PlaceMarkers => createPlaceMarkers(scene, loader, content, world.zone, world),
    placeAhead: (zone: ZoneDef): MarkersAhead => {
      const root: Scene = new Scene();
      return { root, markers: createPlaceMarkers(root, loader, content, zone, world) };
    },
    keep: (): void => keepZones(world.zone, keptNow()),
    release: (): void => {
      releaseOtherZones(content, heldNow());
      keepZones(world.zone, keptNow());
    },
    preload: (live: () => boolean): void => {
      if (quality.tier.preloadNearZones) load(nearZonesOf(world), gate, live);
      else void fetchAhead(filesOf(world.zone), reachableZonesOf(world).map(filesOf), live);
    },
    preloadHere: (live: () => boolean): void => load([world.zone], hereGate, live, needsOf(world.zone)),
    prepare: (): void => {
      const near: ZoneDef[] = apple ? reachableZonesOf(world) : nearZonesOf(world);
      void paced(prepareZonesWork(content, active() ? near : []));
    },
  };
}

export function lightZone(stage: Pick<Stage, 'setAmbience' | 'setHeroLight'>, zone: ZoneDef): void {
  stage.setAmbience(zoneAmbience(zone));
  stage.setHeroLight(zone.heroLight);
}

export function createZoneStage(parts: ZoneParts, first: ZoneView): ZoneStage {
  let view: ZoneView = first;
  parts.keep();
  let markers: PlaceMarkers = parts.place();
  let lit: number | null = null;
  let asked: number = 0;
  let generation: number = 0;
  let ahead: MarkersAhead | null = null;
  let lending: MarkersAhead | null = null;
  const preloadNear = (): void => {
    const origin: number = generation;
    parts.preload((): boolean => generation === origin);
  };
  const preloadHere = (): void => {
    const origin: number = generation;
    asked += 1;
    const mine: number = asked;
    parts.preloadHere((): boolean => generation === origin && asked === mine);
  };
  const wayLight = (world: World): WayLight | null => view.wayLight(world);
  return {
    get view(): ZoneView {
      return view;
    },
    get markers(): PlaceMarkers {
      return markers;
    },
    clear: (): void => {
      generation += 1;
      markers.dispose();
      view.dispose();
    },
    raise: async (): Promise<void> => {
      const raised: RaisedView | null = await parts.next.take();
      view = raised === null ? await parts.build(view.zone) : parts.stand(raised);
      generation += 1;
      lit = null;
      parts.release();
      preloadNear();
      markers = parts.place();
      lending?.markers.dispose();
      lending = ahead;
      ahead = null;
    },
    settled: (): Promise<void> => Promise.all([view.ready, settledMarkers(markers, warnInConsole)]).then((): void => undefined),
    relit: (): readonly FlameSite[] | null => {
      if (view.lightsVersion === lit) return null;
      lit = view.lightsVersion;
      return view.flames;
    },
    wayLight,
    wayComing: (world: World, exit: string): boolean => wayComing(exit, wayLight(world)),
    preloadNear,
    preloadHere,
    raiseNext: (held: () => boolean): Promise<RaisedView | null> => parts.next.begin(held),
    nextFiles: (): Promise<boolean> => parts.next.files(),
    markersAhead: async (zone: ZoneDef): Promise<readonly Object3D[]> => {
      const made: MarkersAhead = parts.placeAhead(zone);
      ahead?.markers.dispose();
      ahead = made;
      await settledMarkers(made.markers, warnInConsole);
      return [made.root];
    },
    prepareNear: (): void => {
      lending?.markers.dispose();
      lending = null;
      parts.prepare();
    },
  };
}
