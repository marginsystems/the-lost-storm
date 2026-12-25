import type { MomentDef, MomentEcho, MomentField, MomentLibrary, StrikeArea, StrikeClearance, StrikeNear, WeightedMoment } from '../content/moment-types.ts';
import type { Content, MonsterDef, PropDef, ZoneDef } from '../content/types.ts';
import { rollDrop } from './loot.ts';
import type { Vec2 } from '../math.ts';
import { DEGREES_TO_RADIANS, distance } from '../math.ts';
import { blockerGap, isWalkable, lineWalkable, propBlockers, routedGrid } from '../nav/grid.ts';
import { findPath, reachFrom } from '../nav/path.ts';
import { xpToReach } from '../progression.ts';
import { pickWeighted } from '../rng.ts';
import { allHold } from './conditions.ts';
import { bountyReduction, grantXp, killReduction, killXp } from './character.ts';
import { dropOnGround } from './ground.ts';
import { goldScale } from './moment-chest.ts';
import { comesOut, isLoose, leftBehind, looseReach, noteReach, noteWait } from './moment-comes.ts';
import { joinChance } from './moment-joining.ts';
import type { TransitObstacle, TransitRules, TransitState } from './moment-transit.ts';
import { createTransit, momentObstacles, stepTransit, TRANSIT_RULES, transitSeed } from './moment-transit.ts';
import { clearOfTallProps, inSight, lowerProps, raiseProps, standClear, standJoined } from './moment-ground.ts';
import { setFlags } from './story.ts';
import { monsterLevel, spawnMonster } from './spawn.ts';
import { rankPack, ranksHere, rollRank } from './ranks.ts';
import { besideFirst } from './party.ts';
import type { EchoState, ItemInstance, MomentFigure, MomentOutcome, MomentState, MonsterState, NpcState, ProjectileState, QueuedShot, World } from './types.ts';

export const MOMENTS = {
  placementTries: 100,
  aimedTries: 60,
  firstAreaTries: 400,
  nearRings: 4,
  ringTries: 400,
  nearWiden: 1.25,
  retry: 2,
  startLifeMin: 0.35,
  startLifeMax: 1,
  settle: 1.2,
  wakeDepth: 0.7,
  presence: 1.4,
  awayLimit: 6,
  strayLimit: 15,
  strayReach: 2.6,
  breather: 40,
  calmDetour: 30,
} as const;

const NO_LOOT = { goldChance: 0, goldMin: 0, goldMax: 0, itemChance: 0 } as const;

function fieldOf(world: World): MomentField | null {
  return world.zone.moments;
}

function live(world: World): number {
  return world.moments.filter((moment: MomentState): boolean => moment.phase !== 'fading').length;
}

function nextInterval(world: World, field: MomentField): number {
  return world.rng.range(field.interval.min, field.interval.max);
}

function figuresOf(def: MomentDef, centre: Vec2): MomentFigure[] {
  return def.echoes.map((entry: MomentEcho, index: number): MomentFigure => ({ echo: index, pos: { x: centre.x + entry.x, z: centre.z + entry.z }, facing: entry.facingDegrees * DEGREES_TO_RADIANS, turned: false, monsterId: null }));
}

function begin(world: World, def: MomentDef, pos: Vec2, combat: boolean, mark: boolean): MomentState {
  const library: MomentLibrary = world.content.moments;
  const moment: MomentState = {
    id: world.nextId,
    def,
    combat,
    level: monsterLevel(world),
    pos: { x: pos.x, z: pos.z },
    phase: mark ? 'mark' : 'dormant',
    timeLeft: mark ? library.telegraph : def.lifetime * world.rng.range(MOMENTS.startLifeMin, MOMENTS.startLifeMax),
    phaseTime: 0,
    armed: distance(world.player.pos, pos) >= def.radius,
    closest: distance(world.player.pos, pos),
    away: 0,
    entered: false,
    strayed: null,
    bounty: 0,
    full: 0,
    reduced: null,
    blocks: null,
    outcome: null,
    chest: 'none',
    figures: figuresOf(def, pos),
    transit: null,
  };
  world.nextId += 1;
  world.moments.push(moment);
  if (mark) world.events.push({ type: 'moment_mark', moment });
  else raiseProps(world, moment);
  return moment;
}

function pickArea(world: World, areas: readonly StrikeArea[]): StrikeArea | null {
  return pickWeighted(world.rng, areas.map((area: StrikeArea): StrikeArea & { readonly weight: number } => ({ ...area, weight: area.radius * area.radius })));
}

function pointIn(world: World, area: StrikeArea): Vec2 {
  const angle: number = world.rng.range(0, Math.PI * 2);
  const reach: number = area.radius * Math.sqrt(world.rng.next());
  return { x: area.x + world.shift.x + Math.cos(angle) * reach, z: area.z + world.shift.z + Math.sin(angle) * reach };
}

function serves(world: World, prop: string): boolean {
  const def: PropDef | undefined = world.content.props.get(prop);
  return def !== undefined && def.service !== null;
}

export interface SafeSpot {
  readonly at: Vec2;
  readonly clear: number;
}

export function safeSpots(world: World, clearance: StrikeClearance): SafeSpot[] {
  const zone: ZoneDef = world.zone;
  const spots: SafeSpot[] = world.npcs.map((npc: NpcState): SafeSpot => ({ at: npc.pos, clear: clearance.safe }));
  if (zone.waypoint !== null) spots.push({ at: zone.waypoint, clear: clearance.waypoint });
  for (const placed of zone.props) if (serves(world, placed.prop)) spots.push({ at: placed, clear: clearance.safe });
  return spots.map((spot: SafeSpot): SafeSpot => ({ at: { x: spot.at.x + world.shift.x, z: spot.at.z + world.shift.z }, clear: spot.clear }));
}

function nearAngle(world: World, near: StrikeNear, aimed: boolean): number {
  if (near.bearing === null || !aimed) return world.rng.range(0, Math.PI * 2);
  const spread: number = (near.bearing.spreadDegrees * Math.PI) / 180;
  return Math.atan2(near.bearing.z, near.bearing.x) + world.rng.range(-spread, spread);
}

function pointNear(world: World, near: StrikeNear, aimed: boolean): Vec2 {
  const angle: number = nearAngle(world, near, aimed);
  const reach: number = world.rng.range(near.min, near.max);
  return { x: world.player.pos.x + Math.cos(angle) * reach, z: world.player.pos.z + Math.sin(angle) * reach };
}

function roomFor(world: World, field: MomentField, def: MomentDef, pos: Vec2): boolean {
  if (!isWalkable(world.grid, pos.x, pos.z)) return false;
  if (safeSpots(world, field.clearance).some((spot: SafeSpot): boolean => distance(spot.at, pos) < def.radius + spot.clear)) return false;
  const bubble: number = sureHolds(world, field) ? def.radius : 0;
  if (world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.def.faction !== world.content.moments.faction && distance(monster.pos, pos) < monster.def.aggroRadius + bubble + field.clearance.packs)) return false;
  if (world.zone.exits.some((exit): boolean => distance(exit, pos) < def.radius + field.clearance.exits)) return false;
  if (!clearOfTallProps(world, def, pos)) return false;
  return world.moments.every((other: MomentState): boolean => distance(other.pos, pos) >= def.radius + other.def.radius + field.clearance.between);
}

function clear(world: World, field: MomentField, def: MomentDef, pos: Vec2): boolean {
  if (!roomFor(world, field, def, pos)) return false;
  if (distance(world.player.pos, pos) < def.radius + field.clearance.hero) return false;
  return !field.avoid.some((keep: StrikeArea): boolean => distance({ x: keep.x + world.shift.x, z: keep.z + world.shift.z }, pos) < def.radius + keep.radius);
}

function clearNear(world: World, field: MomentField, def: MomentDef, pos: Vec2): boolean {
  return roomFor(world, field, def, pos) && lineWalkable(world.grid, world.player.pos, pos) && inSight(world, world.player.pos, pos);
}

export function nearRing(near: StrikeNear, ring: number): StrikeNear {
  return ring === 0 ? near : { ...near, min: near.max * MOMENTS.nearWiden ** (ring - 1), max: near.max * MOMENTS.nearWiden ** ring };
}

function spotBeside(world: World, field: MomentField, def: MomentDef, near: StrikeNear): Vec2 | null {
  for (let ring: number = 0; ring < MOMENTS.nearRings; ring += 1) {
    const around: StrikeNear = nearRing(near, ring);
    for (let attempt: number = 0; attempt < MOMENTS.ringTries; attempt += 1) {
      const pos: Vec2 = pointNear(world, around, ring === 0 && attempt < MOMENTS.aimedTries);
      if (clearNear(world, field, def, pos)) return pos;
    }
  }
  return null;
}

function reachableInSight(world: World, pos: Vec2): boolean {
  return inSight(world, world.player.pos, pos) && findPath(world.grid, world.player.pos, pos).length > 0;
}

function sureHolds(world: World, field: MomentField | null): boolean {
  return field !== null && field.combat && field.sure.length > 0 && allHold(world, field.sure);
}

function canTurn(def: MomentDef): boolean {
  return def.turnChance > 0 && def.echoes.some((entry: MomentEcho): boolean => entry.turns);
}

function pickDef(world: World, field: MomentField): MomentDef | null {
  const table: WeightedMoment[] = field.table.filter((entry: WeightedMoment): boolean => allHold(world, entry.when ?? []));
  const fights: WeightedMoment[] = table.filter((entry: WeightedMoment): boolean => {
    const def: MomentDef | undefined = world.content.moments.defs.get(entry.moment);
    return def !== undefined && canTurn(def);
  });
  const sure: boolean = sureHolds(world, field);
  const entry: WeightedMoment | null = pickWeighted(world.rng, sure && field.first.length > 0 ? field.first : sure && fights.length > 0 ? fights : table);
  return entry === null ? null : (world.content.moments.defs.get(entry.moment) ?? null);
}

function place(world: World, field: MomentField, mark: boolean): MomentState | null {
  const def: MomentDef | null = pickDef(world, field);
  if (def === null) return null;
  const near: StrikeNear | null = sureHolds(world, field) && world.player.alive ? field.near : null;
  const beside: Vec2 | null = near === null ? null : spotBeside(world, field, def, near);
  if (beside !== null) return begin(world, def, beside, field.combat, mark);
  const areaTries: number = near === null ? MOMENTS.placementTries : MOMENTS.firstAreaTries;
  for (let attempt: number = 0; attempt < areaTries; attempt += 1) {
    const area: StrikeArea | null = pickArea(world, field.areas);
    if (area === null) return null;
    const pos: Vec2 = pointIn(world, area);
    if (clear(world, field, def, pos) && (near === null || reachableInSight(world, pos))) return begin(world, def, pos, field.combat, mark);
  }
  return null;
}

function echoDef(world: World, entry: MomentEcho): MonsterDef | null {
  const base: MonsterDef | undefined = world.content.monsters.get(entry.monster);
  if (base === undefined) return null;
  const echo: MonsterDef = { ...base, faction: world.content.moments.faction, loot: NO_LOOT, summon: null, boss: null, xp: 0, poise: { ...base.poise, knockback: base.poise.knockback * world.content.moments.echoKnockback } };
  return entry.look === null ? echo : { ...echo, rig: entry.look.rig, scale: entry.look.scale, gear: entry.look.gear, wear: entry.look.wear };
}

function turning(world: World, moment: MomentState, sure: boolean): MomentFigure[] {
  const able: MomentFigure[] = moment.figures.filter((figure: MomentFigure): boolean => moment.def.echoes[figure.echo]?.turns === true);
  const rolled: MomentFigure[] = able.filter((): boolean => world.rng.chance(moment.def.turnChance));
  const first: MomentFigure | undefined = able[0];
  if (rolled.length === 0) return first !== undefined && sure ? [first] : rolled;
  const joins: number = sure ? 0 : joinChance(world.content.moments.joining, moment.level);
  return joins === 0 ? rolled : able.filter((figure: MomentFigure): boolean => rolled.includes(figure) || world.rng.chance(joins));
}

function turn(world: World, moment: MomentState, sure: boolean): number[] {
  if (!moment.combat) return [];
  const packId: number = world.nextPackId;
  world.nextPackId += 1;
  const turned: number[] = [];
  const rising: { readonly figure: MomentFigure; readonly entry: MomentEcho; readonly def: MonsterDef }[] = [];
  for (const figure of turning(world, moment, sure)) {
    const entry: MomentEcho | undefined = moment.def.echoes[figure.echo];
    const def: MonsterDef | null = entry === undefined ? null : echoDef(world, entry);
    if (entry !== undefined && def !== null) rising.push({ figure, entry, def });
  }
  const bases: MonsterDef[] = rising.map((one): MonsterDef => one.def);
  const ranked: MonsterDef[] = world.zone.ranks && !sure && ranksHere(bases) ? rankPack(world.content, world.rng, rollRank(world.content.packRanks, world.rng, monsterLevel(world)), bases, monsterLevel(world)) : bases;
  const reach: Uint8Array = reachFrom(routedGrid(world.grid), world.player.pos);
  rising.forEach(({ figure, entry, def: base }, index: number): void => {
    const def: MonsterDef = ranked[index] ?? base;
    const monster: MonsterState = spawnMonster(world, def, packId, figure.pos, { summonerId: null, scatter: 0, revived: false, level: monsterLevel(world) });
    standClear(world, monster);
    standJoined(world, monster, reach);
    monster.facing = figure.facing;
    monster.aggro = true;
    monster.foeId = world.player.id;
    monster.restTime = world.content.moments.rouse + turned.length * world.content.moments.stagger;
    const xp: number = (world.content.monsters.get(entry.monster)?.xp ?? 0) * (def.rank?.xp ?? 1);
    moment.bounty += killXp(world, xp, monster.level);
    moment.full += killXp(world, xp, monster.level, 1);
    moment.reduced = killReduction(world, monster.level) ?? moment.reduced;
    world.events.push({ type: 'aggro', monsterId: monster.id });
    figure.turned = true;
    figure.monsterId = monster.id;
    turned.push(monster.id);
  });
  return turned;
}

function zoneObstacles(world: World, moment: MomentState): TransitObstacle[] {
  const rules: TransitRules = TRANSIT_RULES;
  const list: TransitObstacle[] = [];
  for (const placed of world.zone.props) {
    const def: PropDef | undefined = world.content.props.get(placed.prop);
    if (def === undefined || !allHold(world, placed.when)) continue;
    for (const blocker of propBlockers(def, placed.x + world.shift.x - moment.pos.x, placed.z + world.shift.z - moment.pos.z, placed.rotationDegrees)) {
      if (blockerGap(blocker, 0, 0) < moment.def.radius + rules.margin) list.push({ blocker, clearance: rules.clearance });
    }
  }
  return list;
}

function startTransit(world: World, moment: MomentState): TransitState | null {
  return createTransit(world.content, moment.def, [...momentObstacles(world.content, moment.def), ...zoneObstacles(world, moment)], transitSeed(world.rng.state(), moment.id));
}

export function wakeMoment(world: World, moment: MomentState, sure: boolean): void {
  moment.phase = 'awake';
  moment.entered = true;
  moment.stood = 0;
  moment.timeLeft = moment.def.awake;
  moment.phaseTime = 0;
  const turned: number[] = turn(world, moment, sure);
  const player = world.player;
  if (sure && turned.length > 0 && !staged(world, moment) && !isLoose(moment) && player.intent.type === 'move' && distance(player.intent.dest, moment.pos) > moment.def.radius) {
    player.intent = { type: 'idle' };
    player.path = [];
  }
  if (turned.length === 0) moment.transit = startTransit(world, moment);
  world.events.push({ type: 'moment_woke', moment, turned });
  if (turned.length > 0 || !moment.combat || moment.def.chest === null) return;
  moment.chest = 'closed';
  moment.timeLeft = world.content.moments.chest.linger;
  lowerProps(world, moment);
  raiseProps(world, moment);
  world.events.push({ type: 'moment_chest', moment });
}

export function echoMonsters(world: World, moment: MomentState): MonsterState[] {
  const ids: Set<number> = new Set<number>(moment.figures.flatMap((figure: MomentFigure): number[] => (figure.monsterId === null ? [] : [figure.monsterId])));
  return world.monsters.filter((monster: MonsterState): boolean => ids.has(monster.id));
}

function removeEchoes(world: World, moment: MomentState, onlyLiving: boolean): void {
  const gone: Set<number> = new Set<number>(echoMonsters(world, moment).filter((monster: MonsterState): boolean => !onlyLiving || monster.alive).map((monster: MonsterState): number => monster.id));
  if (gone.size === 0) return;
  for (const id of gone) world.events.push({ type: 'monster_remove', monsterId: id });
  world.monsters = world.monsters.filter((monster: MonsterState): boolean => !gone.has(monster.id));
  for (const projectile of world.projectiles) if (gone.has(projectile.ownerId)) world.events.push({ type: 'projectile_end', id: projectile.id, pos: { ...projectile.pos }, hit: false, skill: projectile.skill });
  world.projectiles = world.projectiles.filter((projectile: ProjectileState): boolean => !gone.has(projectile.ownerId));
  world.shots = world.shots.filter((shot: QueuedShot): boolean => !gone.has(shot.projectile.ownerId));
  world.echoes = world.echoes.filter((echo: EchoState): boolean => !gone.has(echo.ownerId));
}

function reward(world: World, moment: MomentState, share: number, items: boolean): void {
  const table = moment.def.reward;
  const gold: number = Math.round(world.rng.int(table.goldMin, table.goldMax) * goldScale(world, moment) * share);
  if (gold > 0) dropOnGround(world, moment.pos, { kind: 'gold', amount: gold });
  if (!items) return;
  for (let index: number = 0; index < table.items; index += 1) {
    if (!world.rng.chance(table.itemChance)) continue;
    const item: ItemInstance | null = rollDrop(world, moment.level, table.rarity, { kind: 'moment', moment: moment.def.id, zone: world.zone.id });
    if (item === null) continue;
    dropOnGround(world, moment.pos, { kind: 'item', item });
  }
}

function end(world: World, moment: MomentState, outcome: MomentOutcome): void {
  if (outcome === 'played' && moment.combat && moment.chest === 'none') reward(world, moment, world.content.moments.playedShare, false);
  if (outcome === 'resolved') {
    if (sureHolds(world, fieldOf(world))) world.strikeTimer = Math.max(world.strikeTimer, MOMENTS.breather);
    reward(world, moment, 1, true);
    const earned: number = Math.max(moment.bounty, xpToReach(world.content.player.xp, world.player.level, world.player.xp, moment.def.reward.raisesTo ?? 0));
    if (earned > 0) grantXp(world, earned, bountyReduction(earned, moment.full, moment.reduced));
    setFlags(world, world.content.moments.cleared);
  }
  if ((outcome === 'left' || outcome === 'faded') && sureHolds(world, fieldOf(world))) world.strikeTimer = world.content.moments.comeback;
  removeEchoes(world, moment, true);
  moment.phase = 'fading';
  moment.outcome = outcome;
  moment.timeLeft = world.content.moments.fade;
  moment.phaseTime = 0;
  world.events.push({ type: 'moment_ended', moment, outcome, heroes: besideFirst(world) });
}

function stepChest(world: World, moment: MomentState): void {
  if (moment.timeLeft > 0) return;
  if (moment.chest === 'opening') {
    moment.chest = 'opened';
    end(world, moment, 'opened');
    return;
  }
  end(world, moment, 'played');
}

function staged(world: World, moment: MomentState): boolean {
  const scene = world.scene;
  return scene !== null && scene.momentId === moment.id && (scene.phase === 'fight' || scene.phase === 'strike');
}

function noteStray(world: World, moment: MomentState, inside: boolean, dt: number): void {
  if (inside) moment.strayed = null;
  else if (moment.strayed !== null) moment.strayed += dt;
  else if (moment.entered && !staged(world, moment)) moment.strayed = 0;
  moment.entered = inside || (moment.entered && moment.strayed === null);
}

function waitsFor(world: World, moment: MomentState, strayed: number, reach: number): boolean {
  return sureHolds(world, fieldOf(world)) && strayed < MOMENTS.strayLimit && reach <= moment.def.radius * MOMENTS.strayReach;
}

export function strayedFromFight(world: World): boolean {
  return world.player.alive && world.moments.some((moment: MomentState): boolean => moment.phase === 'awake' && moment.strayed !== null);
}

function followsAgain(world: World, moment: MomentState, reach: number, dt: number): void {
  if (moment.entered || moment.strayed !== null || reach <= moment.def.radius || !sureHolds(world, fieldOf(world))) return;
  noteWait(world, moment, dt);
  if (!comesOut(world, moment)) return;
  moment.loose = true;
  moment.closest = reach;
}

function stepDormant(world: World, moment: MomentState, inside: boolean, deep: boolean, dt: number): void {
  const sure: boolean = sureHolds(world, fieldOf(world));
  if (!inside) moment.armed = true;
  if (deep && (moment.armed || moment.phaseTime >= MOMENTS.settle)) {
    wakeMoment(world, moment, sure);
    return;
  }
  if (sure && world.player.alive && !staged(world, moment)) {
    noteWait(world, moment, dt);
    if (comesOut(world, moment)) {
      moment.loose = !inside;
      wakeMoment(world, moment, sure);
      return;
    }
    if (leftBehind(world, moment)) {
      end(world, moment, 'faded');
      return;
    }
  }
  if (moment.timeLeft <= 0) end(world, moment, 'faded');
}

function stepAwake(world: World, moment: MomentState, dt: number): void {
  if (moment.chest === 'closed' || moment.chest === 'opening') {
    stepChest(world, moment);
    return;
  }
  const turned: boolean = moment.figures.some((figure: MomentFigure): boolean => figure.turned);
  const fighting: boolean = turned && echoMonsters(world, moment).some((monster: MonsterState): boolean => monster.alive);
  if (turned && !fighting) {
    end(world, moment, 'resolved');
    return;
  }
  if (world.player.alive) {
    const reach: number = distance(world.player.pos, moment.pos);
    if (fighting) followsAgain(world, moment, reach, dt);
    noteStray(world, moment, reach <= (isLoose(moment) ? looseReach(moment) : moment.def.radius), dt);
    if (moment.strayed !== null && !(fighting && waitsFor(world, moment, moment.strayed, reach))) {
      end(world, moment, 'left');
      return;
    }
  }
  const present: boolean = world.player.alive && distance(world.player.pos, moment.pos) < moment.def.radius * MOMENTS.presence;
  moment.away = present ? 0 : moment.away + dt;
  const held: boolean = fighting && (sureHolds(world, world.zone.moments) || moment.away < MOMENTS.awayLimit);
  if (moment.timeLeft <= 0 && !held) end(world, moment, turned ? 'expired' : 'played');
}

function stepMoment(world: World, moment: MomentState, dt: number): boolean {
  if (moment.transit !== null) stepTransit(moment.transit, dt);
  moment.timeLeft -= dt;
  moment.phaseTime += dt;
  const reach: number = world.player.alive ? distance(world.player.pos, moment.pos) : Infinity;
  const inside: boolean = reach < moment.def.radius;
  const deep: boolean = reach < moment.def.radius * MOMENTS.wakeDepth;
  switch (moment.phase) {
    case 'mark':
      noteReach(world, moment);
      if (moment.timeLeft > 0) return true;
      moment.phase = 'dormant';
      moment.timeLeft = moment.def.lifetime;
      moment.phaseTime = 0;
      moment.armed = !inside;
      raiseProps(world, moment);
      world.events.push({ type: 'moment_strike', moment });
      return true;
    case 'dormant':
      stepDormant(world, moment, inside, deep, dt);
      return true;
    case 'awake':
      stepAwake(world, moment, dt);
      return true;
    case 'fading':
      if (moment.timeLeft > 0) return true;
      removeEchoes(world, moment, false);
      lowerProps(world, moment);
      world.events.push({ type: 'moment_gone', momentId: moment.id });
      return false;
  }
  return true;
}

export function stepMoments(world: World, dt: number): void {
  world.moments = world.moments.filter((moment: MomentState): boolean => stepMoment(world, moment, dt));
  const field: MomentField | null = fieldOf(world);
  if (field === null || live(world) >= (sureHolds(world, field) ? 1 : field.max)) return;
  world.strikeTimer -= dt;
  if (world.strikeTimer > 0) return;
  world.strikeTimer = nextInterval(world, field);
  const missed: boolean = place(world, field, true) === null;
  world.strikeMisses = missed ? world.strikeMisses + 1 : 0;
  if (missed) world.strikeTimer = Math.min(world.strikeTimer, MOMENTS.retry);
}

function awakeAround(world: World): MomentState[] {
  if (!world.player.alive) return [];
  return world.moments.filter((moment: MomentState): boolean => moment.phase === 'awake' && !isLoose(moment) && distance(world.player.pos, moment.pos) < moment.def.radius);
}

export function insideAwakeMoment(world: World): boolean {
  return awakeAround(world).length > 0;
}

export function insideChestMoment(world: World): boolean {
  return awakeAround(world).some((moment: MomentState): boolean => moment.chest === 'closed');
}

export function clearMoments(world: World): void {
  for (const moment of world.moments) {
    removeEchoes(world, moment, false);
    lowerProps(world, moment);
    world.events.push({ type: 'moment_gone', momentId: moment.id });
  }
  world.moments = [];
}

export function startMoments(world: World): void {
  clearMoments(world);
  const field: MomentField | null = fieldOf(world);
  world.strikeTimer = field === null ? 0 : sureHolds(world, field) ? field.grace : Math.max(field.grace, nextInterval(world, field));
  if (field === null) return;
  for (let index: number = 0; index < field.start; index += 1) place(world, field, false);
}

export function forceStrike(world: World, at: Vec2, momentId: string | null): MomentState | null {
  const field: MomentField | null = fieldOf(world);
  const named: MomentDef | undefined = momentId === null ? undefined : world.content.moments.defs.get(momentId);
  const def: MomentDef | null = named ?? (field === null ? null : pickDef(world, field)) ?? [...world.content.moments.defs.values()][0] ?? null;
  if (def === null) return null;
  return begin(world, def, at, field?.combat ?? true, true);
}

export function restEchoes(world: World): void {
  for (const moment of world.moments) {
    moment.entered = false;
    moment.strayed = null;
    moment.loose = false;
    moment.stood = 0;
    echoMonsters(world, moment).forEach((monster: MonsterState, order: number): void => {
      monster.restTime = world.content.moments.rouse + order * world.content.moments.stagger;
    });
  }
}

export function momentOfEcho(world: World, monsterId: number): MomentState | null {
  return world.moments.find((moment: MomentState): boolean => moment.figures.some((figure: MomentFigure): boolean => figure.monsterId === monsterId)) ?? null;
}

export function momentFade(world: World, moment: MomentState): number {
  return moment.phase === 'fading' ? Math.min(1, moment.phaseTime / world.content.moments.fade) : 0;
}

export function echoFade(world: World, monsterId: number): number {
  const moment: MomentState | null = momentOfEcho(world, monsterId);
  return moment === null ? 0 : momentFade(world, moment);
}

export function shiftMoments(world: World, by: Vec2): void {
  for (const moment of world.moments) {
    moment.pos = { x: moment.pos.x + by.x, z: moment.pos.z + by.z };
    for (const figure of moment.figures) figure.pos = { x: figure.pos.x + by.x, z: figure.pos.z + by.z };
    for (const monster of echoMonsters(world, moment)) {
      monster.pos = { x: monster.pos.x + by.x, z: monster.pos.z + by.z };
      monster.lastPos = { x: monster.lastPos.x + by.x, z: monster.lastPos.z + by.z };
      monster.path = [];
    }
  }
}

export function fightZones(content: Content): string[] {
  return [...content.zones.values()].filter((zone: ZoneDef): boolean => zone.moments?.combat === true).map((zone: ZoneDef): string => zone.id);
}

function staysCalm(moment: MomentState): boolean {
  return moment.phase === 'awake' ? !moment.figures.some((figure: MomentFigure): boolean => figure.turned) : !canTurn(moment.def);
}

function spent(moment: MomentState): boolean {
  return moment.phase === 'fading' || (moment.phase === 'awake' && moment.chest !== 'closed' && staysCalm(moment));
}

export function nearestFight(world: World): MomentState | null {
  const wayTo = (moment: MomentState): number => distance(world.player.pos, moment.pos) + (staysCalm(moment) ? MOMENTS.calmDetour : 0);
  const open: MomentState[] = world.moments.filter((moment: MomentState): boolean => moment.combat && !spent(moment));
  return open.toSorted((a: MomentState, b: MomentState): number => wayTo(a) - wayTo(b))[0] ?? null;
}

export function strikeGround(world: World): StrikeArea | null {
  const field: MomentField | null = fieldOf(world);
  if (field === null || !field.combat || (field.near !== null && sureHolds(world, field))) return null;
  const widest: StrikeArea | undefined = field.areas.toSorted((a: StrikeArea, b: StrikeArea): number => b.radius - a.radius)[0];
  return widest === undefined ? null : { x: widest.x + world.shift.x, z: widest.z + world.shift.z, radius: widest.radius };
}
