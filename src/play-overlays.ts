import type { Command, GroundItem, ItemInstance, World, WorldEvent } from '../sim/world/types.ts';
import { Vector2 } from 'three';
import { element } from './dom-element.ts';
import type { Hud } from './hud/hud-api.ts';
import type { FlightPoint } from './hud/reward-flight.ts';
import { flyPickups } from './hud/pickup-flight.ts';
import type { Actors } from './render/actors.ts';
import type { TossAge } from './render/drop-toss.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { Overlays } from './render/overlays.ts';
import type { WayLight } from './render/way-light.ts';
import type { WorldTag } from './render/world-tag.ts';
import { createOverlays } from './render/overlays.ts';
import { HEAD_TOP } from './render/head-top.ts';
import { floorUp } from './render/terrain-lift.ts';
import type { SettingsStore } from './settings/store.ts';

import type { Callout } from './shade/company-voice.ts';

const PICKUP_LIFT: number = 0.4;

export interface PlayOverlaysDeps {
  readonly callout: Callout;
  readonly world: World;
  readonly camera: IsoCamera;
  readonly gameSettings: SettingsStore;
  readonly actors: Actors;
  readonly hud: Hud;
  readonly itemImage: (item: ItemInstance) => string | null;
  readonly send: (command: Command) => void;
  readonly clickMarker: (x: number, z: number, hostile: boolean) => void;
  readonly wayLight: () => WayLight | null;
  readonly dropAt?: (groundId: number) => GroundItem | null;
  readonly pickupDrop?: (groundId: number) => boolean;
}

export function createPlayOverlays(deps: PlayOverlaysDeps): Overlays {
  const { world, camera, gameSettings, actors, hud, send, clickMarker } = deps;
  const root: HTMLDivElement = element('overlays', HTMLDivElement);
  const overlays: Overlays = createOverlays(root, camera, {
    nameKeys: (): readonly string[] => gameSettings.keys().bindingsOf('names'),
    heightOf: (id: number): number => actors.heightOf(id),
    labelRiseOf: (id: number, dt: number): number => actors.headRiseOf(id, dt) + HEAD_TOP.gap,
    onPickup: (groundId: number): void => {
      hud.hideGroundItem();
      if (groundId < 0) {
        const shared: GroundItem | null = deps.dropAt?.(groundId) ?? null;
        if (shared !== null) clickMarker(shared.pos.x, shared.pos.z, false);
        deps.pickupDrop?.(groundId);
        return;
      }
      const ground: GroundItem | undefined = world.ground.find((entry: GroundItem): boolean => entry.id === groundId);
      if (ground !== undefined) clickMarker(ground.pos.x, ground.pos.z, false);
      send({ type: 'pickup', groundId });
    },
    onLootEnter: (item: ItemInstance, x: number, y: number): void => hud.showGroundItem(item, x, y),
    onLootMove: (x: number, y: number): void => hud.moveGroundItem(x, y),
    onLootLeave: (): void => hud.hideGroundItem(),
    onTravel: (exit: string): void => send({ type: 'travel', exit }),
    onTalk: (npcId: number): void => send({ type: 'talk', npcId }),
    onWaypoint: (): void => {
      const waypoint = world.zone.waypoint;
      if (waypoint === null) return;
      send({ type: 'move', held: false, dest: { x: waypoint.x, z: waypoint.z } });
      hud.requestMap(true);
    },
    onPortal: (): void => send({ type: 'enter_portal' }),
    onUse: (prop: number): void => send({ type: 'use', prop }),
    wayLight: deps.wayLight,
  }, hud.targets, deps.callout);
  const at: Vector2 = new Vector2();
  const placeOf = (ground: GroundItem): FlightPoint | null => (camera.project(ground.pos.x, floorUp(ground.pos.x, PICKUP_LIFT, ground.pos.z), ground.pos.z, at) ? { x: at.x, y: at.y } : null);
  return {
    ...overlays,
    handle(events: readonly WorldEvent[], current: World): void {
      overlays.handle(events, current);
      flyPickups(events, current, placeOf, deps.itemImage);
    },
    update(dt: number, current: World, hoveredId: number | null, tags?: readonly WorldTag[], extraGround?: readonly GroundItem[], tossAge?: TossAge): void {
      root.classList.toggle('hushed', current.zone.flash !== null);
      overlays.update(dt, current, hoveredId, tags, extraGround, tossAge);
    },
  };
}
