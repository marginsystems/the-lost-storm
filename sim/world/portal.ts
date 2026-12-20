import type { ItemBaseDef, ItemUse, ZoneDef, ZonePoint } from '../content/types.ts';
import { baseOf } from '../items.ts';
import type { Vec2 } from '../math.ts';
import { directionOf, distance, rotate } from '../math.ts';
import { isWalkable, lineOfSight } from '../nav/grid.ts';
import { takeOne } from '../stacks.ts';
import type { PortalChannelIntent, PortalEnd, PortalStage, PortalState, PortalWay } from './portal-types.ts';
import type { ItemInstance, MonsterState, PlayerState, RespawnPoint, World, WorldEvent } from './types.ts';
import { floorOf } from './descent-path.ts';
import { closePortal } from './portal-keep.ts';
import { enterZone, townZone } from './zones.ts';

export const PORTAL = {
  arriveOffset: 1.4,
  ahead: [2.2, 1.7, 1.2],
  turns: [0, 25, -25, 50, -50, 80, -80],
  boss: {
    reach: 1.6,
    away: [3.2, 2.6, 4, 2],
    turns: [0, 35, -35, 70, -70, 110, -110, 145, -145, 180],
    clearance: 1.1,
    room: [0, 90, 180, 270],
    near: 1,
    far: 6,
    step: 0.5,
  },
} as const;

function mark(world: World, stage: PortalStage, zone: string, pos: Vec2): void {
  world.events.push({ type: 'portal', stage, zone, pos: { x: pos.x, z: pos.z } });
}

export function homeSpot(zone: ZoneDef): Vec2 {
  const spot: ZonePoint = zone.portalSpot ?? zone.waypoint ?? zone.playerStart;
  return { x: spot.x, z: spot.z };
}

function homeRespawn(zone: ZoneDef): RespawnPoint {
  return zone.waypoint === null ? { type: 'start' } : { type: 'waypoint' };
}

export function portalEnds(world: World): PortalEnd[] {
  const portal: PortalState | null = world.portal;
  if (portal === null) return [];
  if (world.zone.id === portal.zone) return [{ kind: 'out', way: portal.way, zone: portal.zone, pos: { x: portal.pos.x, z: portal.pos.z }, reach: portal.reach }];
  const town: ZoneDef = townZone(world.content);
  return world.zone.id === town.id ? [{ kind: 'home', way: portal.way, zone: town.id, pos: homeSpot(town), reach: portal.reach }] : [];
}

export function isWayHome(end: PortalEnd | null): boolean {
  return end !== null && end.way === 'boss' && end.kind === 'out';
}

export function portalEndHere(world: World): PortalEnd | null {
  return portalEnds(world)[0] ?? null;
}

export function portalNear(world: World, point: Vec2): PortalEnd | null {
  const end: PortalEnd | null = portalEndHere(world);
  return end !== null && distance(point, end.pos) <= end.reach ? end : null;
}

function bossRoused(world: World): boolean {
  return world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.aggro && monster.def.boss !== null);
}

export function portalSpotAhead(world: World): Vec2 {
  const player: PlayerState = world.player;
  const from: Vec2 = { x: player.pos.x, z: player.pos.z };
  const facing: Vec2 = directionOf(player.facing);
  for (const ahead of PORTAL.ahead) {
    for (const turn of PORTAL.turns) {
      const way: Vec2 = rotate(facing, (turn * Math.PI) / 180);
      const spot: Vec2 = { x: from.x + way.x * ahead, z: from.z + way.z * ahead };
      if (isWalkable(world.grid, spot.x, spot.z) && lineOfSight(world.grid, from, spot)) return spot;
    }
  }
  return from;
}

export function openPortal(world: World, reach: number, at: Vec2 = portalSpotAhead(world), way: PortalWay = 'scroll'): void {
  closePortal(world);
  const pos: Vec2 = { x: at.x, z: at.z };
  world.portal = { ...(floorOf(world.zone) === undefined ? {} : { floor: world.zone }), way, zone: world.zone.id, pos, respawn: world.player.respawn, reach, kept: null };
  mark(world, 'opened', world.zone.id, pos);
}

function roomy(world: World, spot: Vec2): boolean {
  return PORTAL.boss.room.every((turn: number): boolean => {
    const way: Vec2 = rotate({ x: 1, z: 0 }, (turn * Math.PI) / 180);
    return isWalkable(world.grid, spot.x + way.x * PORTAL.boss.clearance, spot.z + way.z * PORTAL.boss.clearance);
  });
}

export function bossPortalSpot(world: World, fallen: Vec2): Vec2 {
  const from: Vec2 = { x: fallen.x, z: fallen.z };
  const toHero: number = Math.atan2(world.player.pos.x - from.x, world.player.pos.z - from.z);
  const facing: Vec2 = distance(world.player.pos, from) > 0 ? { x: Math.sin(toHero), z: Math.cos(toHero) } : { x: 0, z: 1 };
  const wide: number[] = [];
  for (let away: number = PORTAL.boss.near; away <= PORTAL.boss.far; away += PORTAL.boss.step) wide.push(away);
  const passes: readonly (readonly [readonly number[], boolean])[] = [
    [PORTAL.boss.away, true],
    [PORTAL.boss.away, false],
    [wide, false],
  ];
  for (const [rings, needsRoom] of passes) {
    for (const away of rings) {
      for (const turn of PORTAL.boss.turns) {
        const way: Vec2 = rotate(facing, (turn * Math.PI) / 180);
        const spot: Vec2 = { x: from.x + way.x * away, z: from.z + way.z * away };
        if (isWalkable(world.grid, spot.x, spot.z) && lineOfSight(world.grid, from, spot) && (!needsRoom || roomy(world, spot))) return spot;
      }
    }
  }
  return from;
}

function bossStanding(world: World): boolean {
  return world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.def.boss !== null);
}

export function bossWayOpensIn(zone: ZoneDef): boolean {
  return zone.kind !== 'town' && zone.duel === null;
}

export function openBossPortal(world: World, fallen: Vec2): void {
  if (!bossWayOpensIn(world.zone) || bossStanding(world)) return;
  openPortal(world, PORTAL.boss.reach, bossPortalSpot(world, fallen), 'boss');
}

export function stepBossPortals(world: World): void {
  if (floorOf(world.zone) !== undefined && world.runTrial?.cleared === true && world.events.some((event): boolean => event.type === 'run_ended' && event.end === 'cleared')) {
    const warden = world.monsters.find((monster): boolean => monster.id === world.runTrial?.wardenId);
    openBossPortal(world, warden?.pos ?? world.player.pos);
  }
  const fallen: number[] = world.events.flatMap((event: WorldEvent): number[] => (event.type === 'boss_defeated' ? [event.monsterId] : []));
  for (const monsterId of fallen) {
    const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === monsterId);
    if (monster?.def.boss?.opensHideout === true) openBossPortal(world, monster.pos);
  }
}

function channel(world: World, item: ItemInstance, use: ItemUse): void {
  const player: PlayerState = world.player;
  if (world.zone.kind === 'town') {
    world.events.push({ type: 'notice', reason: 'portal_town' });
    return;
  }
  if (bossRoused(world)) {
    world.events.push({ type: 'notice', reason: 'portal_boss' });
    return;
  }
  const at: Vec2 = portalSpotAhead(world);
  player.intent = { type: 'portal_channel', uid: item.uid, life: player.life, reach: use.reach, left: use.channel, at };
  player.path = [];
  player.moving = false;
  mark(world, 'channel', world.zone.id, at);
}

export function useItem(world: World, inventoryIndex: number): void {
  const player: PlayerState = world.player;
  const item: ItemInstance | null = player.inventory[inventoryIndex] ?? null;
  const base: ItemBaseDef | null = item === null ? null : baseOf(world.content, item);
  if (!player.alive || item === null || base === null || base.use === null) return;
  channel(world, item, base.use);
}

export function stepChannel(world: World, intent: PortalChannelIntent, dt: number): void {
  const player: PlayerState = world.player;
  if (!player.alive || player.life < intent.life || bossRoused(world)) {
    player.intent = { type: 'idle' };
    mark(world, 'broken', world.zone.id, intent.at);
    return;
  }
  intent.left -= dt;
  if (intent.left > 0) return;
  player.intent = { type: 'idle' };
  const index: number = player.inventory.findIndex((item: ItemInstance | null): boolean => item !== null && item.uid === intent.uid);
  if (index < 0) return;
  takeOne(world.content, player.inventory, index);
  world.events.push({ type: 'character_changed' });
  openPortal(world, intent.reach, intent.at);
}

function arrive(world: World, pos: Vec2): void {
  const player: PlayerState = world.player;
  player.pos = { x: pos.x, z: pos.z };
  player.path = [];
  player.moving = false;
  player.intent = { type: 'idle' };
}

function goHome(world: World, portal: PortalState): void {
  const town: ZoneDef = townZone(world.content);
  const from: string = world.zone.id;
  enterZone(world, town, homeRespawn(town), true);
  const spot: Vec2 = homeSpot(town);
  arrive(world, { x: spot.x, z: spot.z + PORTAL.arriveOffset });
  world.events.push({ type: 'zone_changed', from, to: town.id });
  mark(world, 'entered', from, portal.pos);
  mark(world, 'arrived', town.id, spot);
}

function goBack(world: World, portal: PortalState): void {
  const target: ZoneDef | undefined = portal.floor ?? world.content.zones.get(portal.zone);
  if (target === undefined) {
    closePortal(world);
    return;
  }
  const from: string = world.zone.id;
  const spot: Vec2 = homeSpot(world.zone);
  enterZone(world, target, portal.respawn);
  arrive(world, portal.pos);
  world.portal = null;
  world.events.push({ type: 'zone_changed', from, to: target.id });
  mark(world, 'entered', from, spot);
  mark(world, 'arrived', target.id, portal.pos);
  mark(world, 'closed', target.id, portal.pos);
}

export function goThrough(world: World, end: PortalEnd): void {
  const portal: PortalState | null = world.portal;
  if (portal === null || !world.player.alive) return;
  switch (end.kind) {
    case 'out':
      goHome(world, portal);
      return;
    case 'home':
      goBack(world, portal);
      return;
  }
}
