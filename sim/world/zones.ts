import { boonTouches } from '../boons.ts';
import type { Work } from '../work.ts';
import { refreshHero } from './character.ts';
import { EMPTY_BUFFER } from './press-buffer.ts';
import { partyMembers } from './party.ts';
import { endTailwind } from './tailwind.ts';
import { restoreDuelGear, wearDuelKit } from './duel-gear.ts';
import { ContentError } from '../content/read.ts';
import type { Content, ZoneCheckpoint, ZoneDef, ZoneExit, ZonePoint } from '../content/types.ts';
import type { StoryFlags } from '../content/story-types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { nearestWalkable, navGridPrepared, navGridWork, prepareNavGrid } from '../nav/grid.ts';
import { zoneGrid } from '../nav/marker-bodies.ts';
import { closeDialogue, spawnNpcs } from './dialogue.ts';
import { syncStoryWards } from './story-wards.ts';
import { dropOnGround } from './ground.ts';
import { spawnPacks } from './monsters.ts';
import { clearAreas } from './areas.ts';
import { clearHazards } from './hazards.ts';
import { clearProjectiles } from './skills.ts';
import { dropChannel } from './channels.ts';
import type { GroundItem, PlayerState, RespawnPoint, World } from './types.ts';
import type { VoidArrival } from './wake.ts';
import { beginVoid } from './wake.ts';
import { clearMoments, startMoments } from './moments.ts';
import { arriveWith } from './npc-walk.ts';
import { leavingWith } from './scene.ts';
import { freshRun } from './packs.ts';
import { closePortal, parkZone, restoreKept } from './portal-keep.ts';
import { floorOf } from './descent-path.ts';
import { endRun, settleRunZone } from './run-state.ts';
import { startRunTrial, syncRunTrial } from './run-trial.ts';
import { exitAllowed } from './exits.ts';
import { writeFlags } from './flags.ts';
import { startQuests } from './quests.ts';

export function startZone(content: Content): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(content.world.start);
  if (zone === undefined) throw new ContentError('world.start', `unknown zone ${content.world.start}`);
  return zone;
}

export function townZone(content: Content): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(content.world.town);
  if (zone === undefined) throw new ContentError('world.town', `unknown zone ${content.world.town}`);
  return zone;
}

export function findExit(zone: ZoneDef, exitId: string): ZoneExit | null {
  return zone.exits.find((exit: ZoneExit): boolean => exit.id === exitId) ?? null;
}

export function findCheckpoint(zone: ZoneDef, checkpointId: string): ZoneCheckpoint | null {
  return zone.checkpoints.find((checkpoint: ZoneCheckpoint): boolean => checkpoint.id === checkpointId) ?? null;
}

function anchorOf(zone: ZoneDef, respawn: RespawnPoint): ZonePoint | null {
  let anchor: ZonePoint | null;
  switch (respawn.type) {
    case 'start':
      anchor = zone.playerStart;
      break;
    case 'exit':
      anchor = findExit(zone, respawn.exit)?.arrival ?? null;
      break;
    case 'checkpoint':
      anchor = findCheckpoint(zone, respawn.checkpoint);
      break;
    case 'waypoint':
      anchor = zone.waypoint;
      break;
  }
  return anchor;
}

export function respawnExists(zone: ZoneDef, respawn: RespawnPoint): boolean {
  return anchorOf(zone, respawn) !== null;
}

function standingRoom(zone: ZoneDef, respawn: RespawnPoint): number {
  let room: number;
  switch (respawn.type) {
    case 'waypoint':
      room = zone.waypoint?.radius ?? 0;
      break;
    case 'checkpoint':
      room = findCheckpoint(zone, respawn.checkpoint)?.radius ?? 0;
      break;
    case 'start':
    case 'exit':
      room = 0;
      break;
  }
  return room;
}

export function respawnPosition(zone: ZoneDef, respawn: RespawnPoint): Vec2 {
  const anchor: ZonePoint = anchorOf(zone, respawn) ?? zone.playerStart;
  return { x: anchor.x, z: anchor.z };
}

export function placePlayer(world: World, player: PlayerState = world.player, spot?: Vec2): void {
  const anchor: Vec2 = respawnPosition(world.zone, player.respawn);
  const fallback: Vec2 = nearestWalkable(world.grid, anchor, standingRoom(world.zone, player.respawn)) ?? anchor;
  player.pos = spot === undefined ? fallback : (nearestWalkable(world.grid, spot, 6) ?? fallback);
  player.knock = { x: 0, z: 0 };
  player.knockGrace = 0;
  player.intent = { type: 'idle' };
  player.path = [];
  player.buffered = EMPTY_BUFFER;
  player.moving = false;
  dropChannel(player);
}

function restoreOnEntry(player: PlayerState): void {
  player.life = player.maxLife;
  player.mana = player.stats.maxMana;
}

export function enterZone(world: World, zone: ZoneDef, respawn: RespawnPoint, keepRun: boolean = false, spot?: Vec2): void {
  if (world.zone.duel !== null) world.heroes.splice(0, world.heroes.length, ...partyMembers(world));
  restoreDuelGear(world);
  for (const hero of partyMembers(world)) endTailwind(world, 'left', hero);
  if (world.portal?.way === 'boss' && world.portal.zone === world.zone.id && zone.id !== townZone(world.content).id) closePortal(world);
  if (world.portal?.floor !== undefined && world.portal.zone === zone.id && world.portal.floor !== zone) closePortal(world);
  parkZone(world);
  closeDialogue(world, false);
  world.scene = null;
  world.wards = [];
  clearMoments(world);
  clearProjectiles(world);
  clearHazards(world);
  clearAreas(world);
  for (const monster of world.monsters) world.events.push({ type: 'monster_remove', monsterId: monster.id });
  world.monsters = [];
  world.spawnedPacks = [];
  world.rankRun = freshRun();
  world.roused = [];
  world.packReturns = [];
  world.cachesOpened = [];
  const carried: GroundItem[] = world.ground.filter((ground: GroundItem): boolean => ground.kept && ground.content.kind === 'item');
  world.ground = [];
  world.surgeTimer = null;
  world.zone = zone;
  world.grid = zoneGrid(world.content, zone, world.player.flags);
  for (const hero of partyMembers(world)) hero.respawn = respawn;
  if (world.run.active?.route !== undefined && !keepRun && floorOf(zone) === undefined) endRun(world, 'left');
  settleRunZone(world, keepRun);
  world.shift = { x: 0, z: 0 };
  const arrival: VoidArrival = world.player.visited.includes(zone.id) ? 'return' : 'first';
  for (const hero of partyMembers(world)) if (!hero.visited.includes(zone.id)) hero.visited.push(zone.id);
  for (const hero of partyMembers(world)) placePlayer(world, hero, spot);
  if (zone.restoresOnEntry) for (const hero of partyMembers(world)) if (hero.alive) restoreOnEntry(hero);
  beginVoid(world, arrival);
  for (const { content, owner } of carried) {
    const holder: PlayerState | undefined = partyMembers(world).find((hero: PlayerState): boolean => hero.id === owner);
    dropOnGround(world, (holder ?? world.player).pos, content, holder?.id ?? null).kept = true;
  }
  for (const hero of partyMembers(world)) startQuests(world, hero);
  spawnNpcs(world);
  if (world.escort !== null) arriveWith(world, world.escort);
  world.escort = null;
  const restored: boolean = restoreKept(world);
  if (!restored) spawnPacks(world);
  if (restored || keepRun) syncRunTrial(world);
  else startRunTrial(world);
  syncStoryWards(world, true);
  startMoments(world);
  if (zone.duel?.gear === 'standard') wearDuelKit(world);
}

export function prepareZoneWork(content: Content, zone: ZoneDef): Work {
  return navGridWork(zone, content.props, content.surfaces, content.player.radius);
}

export function* prepareZonesWork(content: Content, zones: Iterable<ZoneDef>): Work {
  for (const zone of zones) yield* prepareZoneWork(content, zone);
}

export function prepareZone(content: Content, zone: ZoneDef): void {
  prepareNavGrid(zone, content.props, content.surfaces, content.player.radius);
}

export function zonePrepared(content: Content, zone: ZoneDef): boolean {
  return navGridPrepared(zone, content.props, content.surfaces, content.player.radius);
}

export function travelThrough(world: World, exit: ZoneExit): void {
  const target: ZoneDef | undefined = world.content.zones.get(exit.to);
  const sets: StoryFlags | undefined = exit.sets;
  if (target === undefined || (sets !== undefined && !exitAllowed(world, exit))) return;
  const from: string = world.zone.id;
  world.escort = leavingWith(world, exit.id);
  if (sets !== undefined) {
    const keys: readonly string[] = Object.keys(sets);
    const affectsBoons: boolean = boonTouches(world.content, keys);
    for (const hero of partyMembers(world)) {
      if (writeFlags(world, sets, hero) && affectsBoons) refreshHero(world, hero);
    }
  }
  enterZone(world, target, { type: 'exit', exit: exit.toExit });
  world.events.push({ type: 'zone_changed', from, to: target.id });
}

export function stepCheckpoints(world: World, player: PlayerState = world.player): void {
  for (const checkpoint of world.zone.checkpoints) {
    if (player.respawn.type === 'checkpoint' && player.respawn.checkpoint === checkpoint.id) continue;
    if (distance(player.pos, checkpoint) > checkpoint.radius) continue;
    player.respawn = { type: 'checkpoint', checkpoint: checkpoint.id };
    world.events.push({ type: 'checkpoint', hero: player.id, checkpoint: checkpoint.id, pos: { x: checkpoint.x, z: checkpoint.z } });
  }
}
