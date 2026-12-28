import { caveWallLook } from './cave-wall-look.ts';
import { CAUSEWAYS, DRAPE_SURFACE } from './causeway.ts';
import { modelChoices } from './zone-placements.ts';
import { FORGE_ROCKS } from './forge-bank.ts';
import { crusherListed, crusherSite, CRUSHER_MODELS, CRUSHER_SURFACES } from './crusher-site.ts';
import { FORGE_MODELS, FORGE_SURFACES, forgeListed, WIND_MODELS, WIND_SURFACES, windListed } from './wind-site.ts';
import { vaultDress, vaultForms, vaultModel } from './vault-site.ts';
import { MILL_MODELS, MILL_SURFACES, millListed, millSite } from './mill-site.ts';
import type { GateStyle } from './gate-sites.ts';
import { gateModels, gateSite } from './gate-sites.ts';
import { ROAD_GATES } from '../../sim/content/road-gates.ts';
import { shoreKit, STONE_ONLY, type BoundaryKit } from './shore-kits.ts';
import { horizons } from './horizons.ts';
import type { Content, PropDef, ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { zoneMarkerModels, zoneMarkerSurfaces } from '../../sim/content/markers.ts';
import { exitAllowed } from '../../sim/world/exits.ts';
import { waitingFlash } from '../../sim/world/flash.ts';
import { isStair } from '../../sim/world/stair-exit.ts';
import { wearFrames, wearKey, type CharacterNeeds } from '../../sim/wear.ts';
import type { World } from '../../sim/world/types.ts';
import type { RaisesFrom } from '../mobile/quality.ts';
import { shoreGroundSurfaces } from '../../sim/content/shore-surfaces.ts';

export function zoneProps(zone: ZoneDef): string[] {
  const walls: string[] = zone.walls === null ? [] : [...zone.walls.tall, zone.walls.low, zone.walls.corner];
  return [...walls, ...zone.props.map((placed): string => placed.prop), ...(zone.outside?.edge?.props ?? []), ...(zone.outside?.barrier?.rows ?? []).concat(zone.outside?.barrier?.drop ?? []).flatMap((row): readonly string[] => row.far.props.concat(row.near.props)), ...zone.scatter.flatMap((rule): readonly string[] => rule.props), ...(zone.terrain?.cliffs ?? []).flatMap((rule): readonly string[] => rule.props), ...(zone.void?.shore?.props ?? []).map((placed): string => placed.prop), ...(zone.void?.shore?.path?.rubble ?? []), ...(zone.void?.glimpses ?? []).flatMap((glimpse): string[] => glimpse.pieces.map((piece): string => piece.prop)), ...zone.tunnels.flatMap((tunnel): string[] => tunnel.roof.map((piece): string => piece.prop))];
}

function shownProps(content: Content, zone: ZoneDef): string[] {
  const ids: string[] = zoneProps(zone);
  return [...ids, ...ids.flatMap((propId: string): string[] => {
    const opened: string | null = content.props.get(propId)?.cache?.opened ?? null;
    return opened === null ? [] : [opened];
  })];
}

interface Landmarks {
  readonly mill: (content: Content, zone: ZoneDef) => boolean;
  readonly crusher: (content: Content, zone: ZoneDef) => boolean;
  readonly forge: (content: Content, zone: ZoneDef) => boolean;
  readonly wind: (content: Content, zone: ZoneDef) => boolean;
  readonly gate: (content: Content, zone: ZoneDef) => GateStyle | undefined;
}

const STANDING: Landmarks = {
  mill: (content: Content, zone: ZoneDef): boolean => millSite(content, zone) !== undefined,
  crusher: (content: Content, zone: ZoneDef): boolean => crusherSite(content, zone) !== undefined,
  forge: (_content: Content, zone: ZoneDef): boolean => forgeListed(zone),
  wind: (_content: Content, zone: ZoneDef): boolean => windListed(zone),
  gate: (content: Content, zone: ZoneDef): GateStyle | undefined => gateSite(content, zone)?.style,
};

const LISTED: Landmarks = {
  mill: (_content: Content, zone: ZoneDef): boolean => millListed(zone),
  crusher: (_content: Content, zone: ZoneDef): boolean => crusherListed(zone),
  forge: (_content: Content, zone: ZoneDef): boolean => forgeListed(zone),
  wind: (_content: Content, zone: ZoneDef): boolean => windListed(zone),
  gate: (_content: Content, zone: ZoneDef): GateStyle | undefined => ROAD_GATES.get(zone.id),
};

export function zoneModels(content: Content, zone: ZoneDef): Set<string> {
  return modelsWith(STANDING, content, zone);
}

export function possibleZoneModels(content: Content, zone: ZoneDef): Set<string> {
  return modelsWith(LISTED, content, zone);
}

function modelsWith(landmarks: Landmarks, content: Content, zone: ZoneDef): Set<string> {
  const models: Set<string> = new Set<string>();
  for (const propId of shownProps(content, zone)) {
    const def: PropDef | undefined = content.props.get(propId);
    if (def !== undefined) for (const model of modelChoices(def.model)) models.add(model);
  }
  for (const horizon of horizons(zone)) models.add(horizon.model);
  for (const model of zoneMarkerModels(content, zone)) models.add(model);
  for (const form of vaultForms(zone)) models.add(vaultModel(form));
  const kit: BoundaryKit | undefined = shoreKit(zone);
  if (kit !== undefined && !STONE_ONLY) {
    if (landmarks.mill(content, zone)) for (const model of MILL_MODELS) models.add(model);
    const style: GateStyle | undefined = landmarks.gate(content, zone);
    if (style !== undefined) for (const model of gateModels(style)) models.add(model);
    models.add(kit.pier);
    for (const model of kit.courses) models.add(model);
  }
  if (!STONE_ONLY && landmarks.crusher(content, zone)) for (const model of CRUSHER_MODELS) models.add(model);
  if (!STONE_ONLY && landmarks.forge(content, zone)) {
    for (const model of FORGE_MODELS) models.add(model);
    for (const id of FORGE_ROCKS) {
      const prop = content.props.get(id);
      if (prop) models.add(prop.model);
    }
  }
  if (!STONE_ONLY && landmarks.wind(content, zone)) for (const model of WIND_MODELS) models.add(model);
  return models;
}

export function zoneSurfaces(content: Content, zone: ZoneDef, needs?: CharacterNeeds): Set<string> {
  const ids: Set<string> = new Set<string>(Object.values(zone.floors));
  if ((CAUSEWAYS.get(zone.id)?.drapes.length ?? 0) > 0) ids.add(DRAPE_SURFACE);
  for (const horizon of horizons(zone)) for (const id of Object.values(horizon.surfaces)) ids.add(id);
  const kit: BoundaryKit | undefined = shoreKit(zone);
  if (kit !== undefined && !STONE_ONLY) for (const id of Object.values(kit.surfaces)) ids.add(id);
  if (!STONE_ONLY && crusherSite(content, zone)) for (const id of Object.values(CRUSHER_SURFACES)) ids.add(id);
  if (!STONE_ONLY && forgeListed(zone)) for (const id of Object.values(FORGE_SURFACES)) ids.add(id);
  if (!STONE_ONLY && windListed(zone)) for (const id of Object.values(WIND_SURFACES)) ids.add(id);
  if (kit && !STONE_ONLY && millSite(content, zone)) for (const id of Object.values(MILL_SURFACES)) ids.add(id);
  if (zone.outside !== null) ids.add(zone.outside.surface);
  if (zone.terrain !== null) {
    ids.add(zone.terrain.cliff);
    for (const blend of zone.terrain.blends) ids.add(blend.surface);
  }
  for (const fall of zone.falls) ids.add(fall.surface);
  const shoreSurface: string | null = zone.void?.shore?.surface ?? null;
  if (shoreSurface !== null) ids.add(shoreSurface);
  const pathSurface: string | null = zone.void?.shore?.path?.surface ?? null;
  if (pathSurface !== null) ids.add(pathSurface);
  for (const id of shoreGroundSurfaces(zone.void?.shore)) ids.add(id);
  for (const propId of shownProps(content, zone)) {
    const def: PropDef | undefined = content.props.get(propId);
    if (def !== undefined) for (const id of Object.values(def.surfaces)) ids.add(id);
  }
  for (const id of zoneMarkerSurfaces(content, zone)) ids.add(id);
  const walls: CaveWallLook | null = caveWallLook(zone);
  if (walls !== null) ids.add(walls.surface);
  for (const form of vaultForms(zone)) for (const id of Object.values(vaultDress(zone, form))) ids.add(id);
  for (const attachment of content.attachments.values()) {
    if (needs !== undefined && !needs.attachments.has(attachment.id)) continue;
    for (const id of Object.values(attachment.surfaces)) ids.add(id);
  }
  const frames: readonly string[] = needs === undefined ? [] : wearFrames(content);
  for (const wearable of content.wearables.values()) {
    if (needs !== undefined && !frames.some((frame: string): boolean => needs.wearables.has(wearKey(frame, wearable.id)))) continue;
    for (const id of Object.values(wearable.surfaces)) ids.add(id);
  }
  return ids;
}

export function momentSurfaces(content: Content): Set<string> {
  const ids: Set<string> = new Set<string>();
  for (const def of content.moments.defs.values()) {
    ids.add(def.ground);
    for (const placed of def.props) {
      const prop: PropDef | undefined = content.props.get(placed.prop);
      if (prop !== undefined) for (const id of Object.values(prop.surfaces)) ids.add(id);
    }
  }
  return ids;
}

export function neighbourZones(content: Content, zone: ZoneDef, flash: ZoneDef | null): ZoneDef[] {
  const ids: Set<string> = new Set<string>(zone.exits.map((exit: ZoneExit): string => exit.to));
  if (zone.flash !== null) ids.add(zone.flash.into);
  if (flash !== null) ids.add(flash.id);
  ids.delete(zone.id);
  return [...ids].map((id: string): ZoneDef | undefined => content.zones.get(id)).filter((found: ZoneDef | undefined): found is ZoneDef => found !== undefined);
}

export function cachedZones(content: Content, zone: ZoneDef, releaseOthers: boolean, flash: ZoneDef | null): Set<ZoneDef> {
  return new Set<ZoneDef>(releaseOthers ? [] : [zone, ...neighbourZones(content, zone, flash)]);
}

export function nearZonesOf(world: World): ZoneDef[] {
  return neighbourZones(world.content, world.zone, waitingFlash(world));
}

export function reachableZonesOf(world: World, first?: ZoneDef): ZoneDef[] {
  const exits: ZoneExit[] = world.zone.exits.filter((exit: ZoneExit): boolean => exitAllowed(world, exit));
  const zones: ZoneDef[] = neighbourZones(world.content, { ...world.zone, exits }, waitingFlash(world));
  if (first === undefined || zones.indexOf(first) <= 0) return zones;
  return [first, ...zones.filter((zone: ZoneDef): boolean => zone !== first)];
}

function openAreas(world: World): ZoneDef[] {
  return world.zone.exits
    .filter((exit: ZoneExit): boolean => !isStair(exit) && exitAllowed(world, exit))
    .map((exit: ZoneExit): ZoneDef | undefined => world.content.zones.get(exit.to))
    .filter((zone: ZoneDef | undefined): zone is ZoneDef => zone !== undefined && zone.kind !== 'void');
}

export function nextAreaOf(world: World): ZoneDef | null {
  const open: ZoneDef[] = openAreas(world);
  if (world.zone.kind === 'void') return open[0] ?? nearZonesOf(world).find((zone: ZoneDef): boolean => zone.kind !== 'void') ?? null;
  const fresh: ZoneDef[] = open.filter((zone: ZoneDef): boolean => !world.player.visited.includes(zone.id));
  return fresh.find((zone: ZoneDef): boolean => zone.level >= world.zone.level) ?? fresh[0] ?? null;
}

export function areaToRaise(world: World, from: RaisesFrom): ZoneDef | null {
  return from === 'mist' && world.zone.kind !== 'void' ? null : nextAreaOf(world);
}

export function keptZonesOf(world: World, releaseOthers: boolean): Set<ZoneDef> {
  return cachedZones(world.content, world.zone, releaseOthers, waitingFlash(world));
}

export function zonesToHold(world: World, releaseOthers: boolean, from: RaisesFrom): Set<ZoneDef> {
  const ahead: ZoneDef | null = areaToRaise(world, from);
  return new Set<ZoneDef>([world.zone, ...keptZonesOf(world, releaseOthers), ...(ahead === null ? [] : [ahead])]);
}

export interface ZoneResources {
  readonly models: Set<string>;
  readonly surfaces: Set<string>;
}

export function zoneResources(content: Content, zones: Iterable<ZoneDef>, needs?: CharacterNeeds): ZoneResources {
  const models: Set<string> = new Set<string>();
  const surfaces: Set<string> = new Set<string>();
  for (const zone of zones) {
    for (const model of zoneModels(content, zone)) models.add(model);
    for (const id of zoneSurfaces(content, zone, needs)) surfaces.add(id);
  }
  return { models, surfaces };
}
