import type { DeathPenalty, XpCurve, ZoneCheckpoint, ZoneDef, ZoneReturn } from '../content/types.ts';
import { distance } from '../math.ts';
import { xpToNextLevel } from '../progression.ts';
import { key } from '../text/translate.ts';
import { clearAreas } from './areas.ts';
import { deathLesson } from './death-lesson.ts';
import type { DeathLesson } from './death-lesson.ts';
import { clearHazards } from './hazards.ts';
import { othersStand, partyMembers } from './party.ts';
import { clearProjectiles } from './skills.ts';
import type { MonsterState, PlayerState, RespawnChoice, RespawnPoint, World, WorldEvent } from './types.ts';
import { enterZone, placePlayer, townZone } from './zones.ts';
import { restEchoes } from './moments.ts';

export const STORM_KILLER: string = key('The storm');

export interface DeathState {
  readonly killer: string;
  readonly skill: string;
  elapsed: number;
  readonly xpLost: number;
  readonly lesson?: DeathLesson | null;
}

export function choicesOpen(world: World, hero: PlayerState = world.player): boolean {
  return !hero.alive && hero.death !== null && hero.death.elapsed >= world.content.player.respawnDelay;
}

export function penaltyFor(penalty: DeathPenalty, curve: XpCurve, level: number, xp: number): number {
  if (level < penalty.minLevel) return 0;
  return Math.max(0, Math.min(xp, Math.round(xpToNextLevel(curve, level) * penalty.xpPercent)));
}

function resetMonster(monster: MonsterState): void {
  monster.aggro = false;
  monster.life = monster.maxLife;
  monster.pos = { x: monster.home.x, z: monster.home.z };
  monster.knock = { x: 0, z: 0 };
  monster.action = null;
  monster.brand = null;
  monster.burn = null;
  monster.path = [];
  monster.stance = 'approach';
  monster.blindTime = 0;
  monster.stuckTime = 0;
  monster.restTime = 0;
  monster.stalledFor = null;
  monster.leashTime = 0;
  monster.returning = false;
  monster.lastPos = { x: monster.pos.x, z: monster.pos.z };
  monster.lastTravel = 0;
  monster.stagger = 0;
  monster.interrupts = 0;
  monster.phase = 0;
  monster.nextSkill = null;
  monster.cooldowns = {};
  monster.foeId = null;
  monster.tempo = 1;
  monster.tempoTime = 0;
  monster.unison = { seen: false, lookUntil: 0, flinchUntil: 0 };
  monster.recovery = { guard: 0, strain: 0, unbroken: 0, stunned: 0, buildup: 0, resistance: 0 };
}

export function revive(world: World, player: PlayerState = world.player): void {
  player.alive = true;
  player.life = player.maxLife;
  player.mana = player.stats.maxMana;
  player.cooldowns = {};
  player.combo = null;
  player.stagger = 0;
  player.interrupts = 0;
  player.root = 0;
  player.tempo = 1;
  player.tempoTime = 0;
  player.brand = null;
  player.burn = null;
  player.held = [];
  player.pivot = null;
  player.momentum = { skill: null, value: 0, quiet: 0 };
  player.invulnerable = world.content.player.respawnInvulnerability;
  player.death = null;
}

function returnZone(world: World): ZoneDef | null {
  const back: ZoneReturn | null = world.zone.deathReturn;
  return back === null ? null : (world.content.zones.get(back.zone) ?? null);
}

export function restPoint(world: World, hero: PlayerState = world.player): RespawnPoint {
  if (hero.respawn.type === 'checkpoint' || hero.respawn.type === 'waypoint') return hero.respawn;
  const from = hero.pos;
  const nearest: ZoneCheckpoint | undefined = world.zone.checkpoints.toSorted((a: ZoneCheckpoint, b: ZoneCheckpoint): number => distance(from, a) - distance(from, b))[0];
  return nearest === undefined ? hero.respawn : { type: 'checkpoint', checkpoint: nearest.id };
}

function resetZone(world: World): void {
  clearProjectiles(world);
  clearHazards(world);
  clearAreas(world);
  for (const monster of world.monsters) if (monster.alive) resetMonster(monster);
  restEchoes(world);
}

function riseBesideParty(world: World, choice: RespawnChoice, hero: PlayerState): void {
  if (choice === 'town') return;
  hero.respawn = restPoint(world, hero);
  revive(world, hero);
  placePlayer(world, hero);
  if (!othersStand(world, hero)) resetZone(world);
  world.events.push({ type: 'player_respawn', hero: hero.id });
}

export function respawnPlayer(world: World, choice: RespawnChoice, hero: PlayerState = world.player): void {
  if (!choicesOpen(world, hero)) return;
  if (partyMembers(world).length > 1) {
    riseBesideParty(world, choice, hero);
    return;
  }
  const town = world.zone.kind === 'town' ? world.zone : townZone(world.content);
  const outside: ZoneDef | null = choice === 'checkpoint' ? returnZone(world) : null;
  const away: boolean = choice === 'town' && town.id !== world.zone.id;
  if (choice === 'town' && !away) world.player.respawn = { type: 'start' };
  revive(world);
  const from: string = world.zone.id;
  if (outside !== null && world.zone.deathReturn !== null) {
    enterZone(world, outside, { type: 'exit', exit: world.zone.deathReturn.exit }, true);
    world.events.push({ type: 'zone_changed', from, to: outside.id });
  } else if (away) {
    enterZone(world, town, { type: 'start' }, true);
    world.events.push({ type: 'zone_changed', from, to: town.id });
  } else {
    if (choice === 'checkpoint') world.player.respawn = restPoint(world);
    placePlayer(world);
    resetZone(world);
  }
  world.events.push({ type: 'player_respawn', hero: hero.id });
}

function recordDeath(world: World, player: PlayerState, event: Extract<WorldEvent, { readonly type: 'damage' }>): void {
  if (player.death !== null) return;
  const source: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === event.sourceId);
  const xpLost: number = world.zone.duel === null ? penaltyFor(world.content.player.deathPenalty, world.content.player.xp, player.level, player.xp) : 0;
  player.xp -= xpLost;
  player.death = { killer: source?.def.name ?? STORM_KILLER, skill: event.skill.name, elapsed: 0, xpLost, lesson: deathLesson(world, player, event, source) };
  if (othersStand(world, player)) return;
  for (const monster of world.monsters) monster.aggro = false;
}

export function stepDeath(world: World, dt: number): void {
  for (const player of partyMembers(world)) {
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (!player.alive && player.death !== null) player.death.elapsed += dt;
    for (const event of world.events) {
      if (event.type === 'damage' && event.killed && event.targetId === player.id) recordDeath(world, player, event);
    }
  }
}
