import { pursuitGoal, type Pursuit } from './pursuit.ts';
import { stepClock } from './clock-beams.ts';
import { attacksHeld } from './glitch-hold.ts';
import type { AmbushBehaviour, StalkerBehaviour, SummonDef, SwarmBehaviour } from '../content/combat-types.ts';
import type { BossDef, MonsterDef, RangedBehaviour, SkillDef, SurgeRules, ZonePack } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { clamp, directionOf, distance, facingOf, fartherThan, normalize, rotate, within } from '../math.ts';
import { isWalkable, lineOfSight, lineWalkable, nearestWalkable, routedGrid } from '../nav/grid.ts';
import type { NavGrid } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import { lifePhase, openerQueued, pickBossSkill } from './boss.ts';
import { aggroPack, findActor } from './combat.ts';
import { anchoredGoal, onBeat, passOver, stepMeasureAfter } from './count.ts';
import { allHold } from './conditions.ts';
import type { Steering, SteerStep } from './movement.ts';
import { beingKnocked, faceToward, steerAlong, steerToward, stepKnock, stepTimers } from './movement.ts';
import { stepRecovery } from './poise.ts';
import { blockedReason, startSkill, stepAction } from './skills.ts';
import { needsPivot, turnInPlace, TURNING } from './pivot.ts';
import { monsterLevel, SPAWN, spawnMonster } from './spawn.ts';
import { stepTrail } from './trail.ts';
import { alarmTarget, freshRun, spawnPack, surgeExtra, wakePack } from './packs.ts';
import { mayStrike } from './factions.ts';
import type { Side } from './factions.ts';
import { homeReached, LEASH, shellPoint, shutOut } from './leash.ts';
import { wardedFrom } from './wards.ts';
import { canPay, revivable } from './revive.ts';
import { hasWoundedAlly } from './heal.ts';
import { ledAim } from './lead.ts';
import { roomAhead } from './queue.ts';
import { canFactionFeudMonster, monsterFrameOf, noiseMightReach, type MonsterFrame } from './monster-index.ts';
import { insideShell } from './shell.ts';
import { heldInUnison, lookTogether } from './unison.ts';
import type { Actor, MomentState, MonsterStance, MonsterState, World, WorldEvent } from './types.ts';
import { canReach, sameFloor } from './floors.ts';
import { wadePace } from './wade.ts';

export const MONSTERS = {
  anchorRest: 0.4,
  mendAfter: 4,
  repathInterval: 0.45,
  repathDrift: 1,
  corpseTime: 6,
  retreatSpeed: 0.75,
  strafeSpeed: 0.45,
  strafeAngle: 1.35,
  holdBand: 0.8,
  retreatBand: 1.2,
  retreatProbe: 1.5,
  roomBand: 1.5,
  engageBand: 0.6,
  blindGrace: 0.6,
  sightFlicker: 0.1,
  stuckFraction: 0.3,
  stuckLimit: 0.3,
  restTime: 0.6,
  queueRoom: 1,
  queueBodies: 2,
  queuePatience: 2,
  stillStep: 1e-4,
  blockedGrace: 0.1,
  orbitBand: 1.5,
  orbitPull: 0.7,
  orbitSpeed: 0.85,
  feudReach: 1.5,
  strandSeconds: 2,
  strandReach: 6,
  strandSpeed: 2.5,
  swarmTurn: 2.399963,
  swarmSide: 0.75,
} as const;

const STEERING: Steering = { maxTurnRate: 11.5, minTurnRate: 2, turnGain: 20, fullSpeedAngle: 0.25, sharpAngle: 1, sharpSpeed: 0.3, passRadius: 0.45, settleRadius: 0.2 };

function towardOf(monster: MonsterState, target: Vec2): Vec2 {
  return normalize({ x: target.x - monster.pos.x, z: target.z - monster.pos.z }, directionOf(monster.facing));
}

function face(monster: MonsterState, target: Vec2, dt: number): void {
  faceToward(monster, { x: target.x - monster.pos.x, z: target.z - monster.pos.z }, TURNING.monsterRate * dt);
}

function travel(world: World, monster: MonsterState, direction: Vec2, speed: number, foe: Vec2, dt: number): void {
  if (monster.root > 0) {
    face(monster, foe, dt);
    return;
  }
  const step: SteerStep = steerToward(routedGrid(world.grid), monster, facingOf(direction), speed * wadePace(world, monster) * dt, dt, STEERING);
  monster.lastTravel = step.tried;
  monster.moving = step.moved > MONSTERS.stillStep || (step.tried > 0 && monster.stuckTime < MONSTERS.blockedGrace);
}

function approach(world: World, monster: MonsterState, target: Vec2, dt: number): void {
  if (monster.root > 0) {
    face(monster, target, dt);
    return;
  }
  monster.repathTimer -= dt;
  const goal: Vec2 | undefined = monster.path.at(-1);
  const drifted: boolean = goal === undefined || distance(goal, target) > MONSTERS.repathDrift;
  if (monster.repathTimer <= 0 && drifted) {
    monster.path = findPath(routedGrid(world.grid), monster.pos, target);
    monster.repathTimer = MONSTERS.repathInterval;
  }
  if (monster.path.length === 1 && lineWalkable(routedGrid(world.grid), monster.pos, target)) monster.path = [{ x: target.x, z: target.z }];
  if (monster.path.length === 0) {
    face(monster, target, dt);
    return;
  }
  const step: SteerStep = steerAlong(routedGrid(world.grid), monster, monster.path, monster.def.moveSpeed * wadePace(world, monster) * dt, dt, STEERING);
  if (monster.path.length === 0) monster.repathTimer = 0;
  monster.lastTravel = step.tried;
  monster.moving = step.moved > MONSTERS.stillStep || (step.tried > 0 && monster.stuckTime < MONSTERS.blockedGrace);
}

function attack(world: World, monster: MonsterState, skill: SkillDef, foe: Actor, dt: number): boolean {
  if (blockedReason(monster, skill) !== null || attacksHeld(world) || !onBeat(world, monster)) return false;
  const aim: Vec2 = ledAim(foe, monster.def.behaviour.type === 'ranged' ? monster.def.behaviour.lead : 0);
  const toward: Vec2 = { x: aim.x - monster.pos.x, z: aim.z - monster.pos.z };
  if (needsPivot(monster, skill, toward)) {
    turnInPlace(world, monster, toward, dt);
    return true;
  }
  startSkill(world, monster, skill, toward);
  monster.nextSkill = null;
  stepMeasureAfter(world, monster, skill);
  return true;
}

function chosenSkill(world: World, monster: MonsterState): SkillDef | null {
  if (monster.def.boss === null) return world.content.skills.get(monster.def.skill) ?? null;
  if (lifePhase(monster, monster.def.boss) > monster.phase) monster.nextSkill = null;
  monster.nextSkill ??= pickBossSkill(world, monster, monster.def.boss);
  return monster.nextSkill;
}

function chase(world: World, monster: MonsterState, skill: SkillDef, foe: Actor, dt: number, pursuit: Pursuit | null): void {
  const gap: number = distance(monster.pos, foe.pos) - foe.radius;
  const sight: boolean = gap <= skill.engageRange + MONSTERS.engageBand && canReach(world, monster.pos, foe.pos);
  const inReach: boolean = sight && gap <= skill.engageRange;
  const waiting: boolean = sight && monster.stance === 'engage' && blockedReason(monster, skill) !== null;
  if (inReach || waiting) {
    monster.stance = 'engage';
    if (!inReach || !attack(world, monster, skill, foe, dt)) face(monster, foe.pos, dt);
    return;
  }
  passOver(world, monster);
  monster.stance = 'approach';
  const goal: Vec2 = anchoredGoal(world, monster, pursuitGoal(world, pursuit, monster, foe, skill.engageRange));
  if (distance(goal, monster.pos) <= MONSTERS.anchorRest) face(monster, foe.pos, dt);
  else approach(world, monster, goal, dt);
}

function rangeStance(monster: MonsterState, behaviour: RangedBehaviour, gap: number, sight: boolean, roomBehind: boolean, reach: number): MonsterStance {
  const blind: boolean = monster.blindTime > MONSTERS.blindGrace;
  const away: boolean = blind || gap > Math.max(behaviour.preferredRange + MONSTERS.holdBand, reach);
  const blockedInReach: boolean = monster.stuckTime > 0 && gap <= reach;
  if (monster.stance === 'approach' || monster.stance === 'engage') return sight && (gap <= behaviour.preferredRange || blockedInReach) ? 'hold' : 'approach';
  if (away) return 'approach';
  if (monster.stance === 'hold') return gap < behaviour.retreatRange && roomBehind ? 'retreat' : 'hold';
  return gap > behaviour.retreatRange + MONSTERS.retreatBand || !roomBehind ? 'hold' : 'retreat';
}

function keepRange(world: World, monster: MonsterState, behaviour: RangedBehaviour, skill: SkillDef, foe: Actor, dt: number, pursuit: Pursuit | null): void {
  const gap: number = distance(monster.pos, foe.pos);
  const toward: Vec2 = towardOf(monster, foe.pos);
  const sight: boolean = canReach(world, monster.pos, foe.pos);
  const lostSight: boolean = !sight && monster.blindTime === 0;
  monster.blindTime = sight ? 0 : monster.blindTime + dt;
  const reach: number = skill.engageRange + foe.radius;
  if (sight && gap <= reach && attack(world, monster, skill, foe, dt)) return;
  if (!sight && gap <= reach && monster.blindTime <= MONSTERS.sightFlicker && (monster.stance === 'approach' || monster.stance === 'engage')) {
    face(monster, foe.pos, dt);
    return;
  }
  const probe: number = MONSTERS.retreatProbe + (monster.stance === 'retreat' ? 0 : MONSTERS.roomBand);
  const behind: Vec2 = { x: monster.pos.x - toward.x * probe, z: monster.pos.z - toward.z * probe };
  monster.stance = rangeStance(monster, behaviour, gap, sight, lineWalkable(routedGrid(world.grid), monster.pos, behind) && insideShell(world, monster, behind), reach);
  switch (monster.stance) {
    case 'approach':
    case 'engage':
      approach(world, monster, pursuitGoal(world, pursuit, monster, foe, skill.engageRange), dt);
      return;
    case 'retreat':
      travel(world, monster, { x: -toward.x, z: -toward.z }, monster.def.moveSpeed * MONSTERS.retreatSpeed, foe.pos, dt);
      return;
    case 'hold':
      if (lostSight) {
        monster.strafeSign = -monster.strafeSign;
        monster.restTime = MONSTERS.restTime;
      }
      travel(world, monster, rotate(toward, MONSTERS.strafeAngle * monster.strafeSign), monster.def.moveSpeed * MONSTERS.strafeSpeed, foe.pos, dt);
      return;
  }
}

function circle(world: World, monster: MonsterState, foe: Actor, range: number, gap: number, dt: number): void {
  monster.stance = 'hold';
  const pull: number = clamp((gap - range) / MONSTERS.orbitBand, -1, 1);
  const heading: Vec2 = rotate(towardOf(monster, foe.pos), (Math.PI / 2 - pull * MONSTERS.orbitPull) * monster.strafeSign);
  travel(world, monster, heading, monster.def.moveSpeed * MONSTERS.orbitSpeed, foe.pos, dt);
}

function stalk(world: World, monster: MonsterState, behaviour: StalkerBehaviour, skill: SkillDef, foe: Actor, dt: number, pursuit: Pursuit | null): void {
  const gap: number = distance(monster.pos, foe.pos) - foe.radius;
  const sight: boolean = canReach(world, monster.pos, foe.pos);
  if (sight && gap <= skill.engageRange && attack(world, monster, skill, foe, dt)) return;
  if (!sight || gap > behaviour.orbitRange + MONSTERS.orbitBand) {
    monster.stance = 'approach';
    approach(world, monster, pursuitGoal(world, pursuit, monster, foe, skill.engageRange), dt);
    return;
  }
  circle(world, monster, foe, behaviour.orbitRange, gap, dt);
}

function sideOf(monster: MonsterState): Vec2 {
  return directionOf(monster.id * MONSTERS.swarmTurn);
}

function flankOf(world: World, monster: MonsterState, foe: Actor, ring: number): Vec2 {
  const side: Vec2 = sideOf(monster);
  const flank: Vec2 = { x: foe.pos.x + side.x * (ring + foe.radius), z: foe.pos.z + side.z * (ring + foe.radius) };
  return isWalkable(world.grid, flank.x, flank.z) ? flank : foe.pos;
}

function onItsSide(monster: MonsterState, foe: Actor): boolean {
  const side: Vec2 = sideOf(monster);
  const from: Vec2 = normalize({ x: monster.pos.x - foe.pos.x, z: monster.pos.z - foe.pos.z }, side);
  return from.x * side.x + from.z * side.z >= MONSTERS.swarmSide;
}

function turnTowardSide(monster: MonsterState, foe: Actor): number {
  const side: Vec2 = sideOf(monster);
  const fromX: number = monster.pos.x - foe.pos.x;
  const fromZ: number = monster.pos.z - foe.pos.z;
  return fromX * side.z - fromZ * side.x >= 0 ? 1 : -1;
}

function swarm(world: World, monster: MonsterState, behaviour: SwarmBehaviour, skill: SkillDef, foe: Actor, dt: number, pursuit: Pursuit | null): void {
  const gap: number = distance(monster.pos, foe.pos) - foe.radius;
  const sight: boolean = canReach(world, monster.pos, foe.pos);
  if (sight && gap <= skill.engageRange && attack(world, monster, skill, foe, dt)) return;
  if (!sight || gap > behaviour.ring + MONSTERS.orbitBand) {
    monster.stance = 'approach';
    const route = pursuitGoal(world, pursuit, monster, foe, skill.engageRange);
    approach(world, monster, sight && route === foe.pos ? flankOf(world, monster, foe, behaviour.ring) : route, dt);
    return;
  }
  const ready: boolean = blockedReason(monster, skill) === null;
  if (ready && onItsSide(monster, foe)) {
    monster.stance = 'approach';
    approach(world, monster, foe.pos, dt);
    return;
  }
  if (ready) monster.strafeSign = turnTowardSide(monster, foe);
  circle(world, monster, foe, behaviour.ring, gap, dt);
}

function lurk(world: World, monster: MonsterState, behaviour: AmbushBehaviour, skill: SkillDef, foe: Actor, dt: number, pursuit: Pursuit | null): void {
  const gap: number = distance(monster.pos, foe.pos) - foe.radius;
  const sight: boolean = canReach(world, monster.pos, foe.pos);
  if (sight && gap <= skill.engageRange && attack(world, monster, skill, foe, dt)) return;
  const ready: boolean = blockedReason(monster, skill) === null;
  if (!sight || gap > skill.engageRange || (ready && gap > behaviour.spring)) {
    monster.stance = 'approach';
    approach(world, monster, pursuitGoal(world, pursuit, monster, foe, skill.engageRange), dt);
    return;
  }
  const toward: Vec2 = towardOf(monster, foe.pos);
  const behind: Vec2 = { x: monster.pos.x - toward.x * MONSTERS.retreatProbe, z: monster.pos.z - toward.z * MONSTERS.retreatProbe };
  if (gap < behaviour.spring && lineWalkable(routedGrid(world.grid), monster.pos, behind) && insideShell(world, monster, behind)) {
    monster.stance = 'retreat';
    travel(world, monster, { x: -toward.x, z: -toward.z }, monster.def.moveSpeed * MONSTERS.retreatSpeed, foe.pos, dt);
    return;
  }
  monster.stance = 'hold';
  face(monster, foe.pos, dt);
}

function wakeRadius(def: MonsterDef): number {
  return def.behaviour.type === 'ambush' ? Math.min(def.aggroRadius, def.behaviour.spring) : def.aggroRadius;
}

function summonOf(world: World, monster: MonsterState, summon: SummonDef, dt: number): void {
  monster.summonTimer -= dt;
  if (monster.summonTimer > 0) return;
  monster.summonTimer = summon.cooldown;
  const def: MonsterDef | undefined = world.content.monsters.get(summon.monster ?? monster.def.id);
  if (def === undefined) return;
  const called: number = world.monsters.filter((other: MonsterState): boolean => other.alive && other.summonerId === monster.id).length;
  const spent: number = monster.summoned ?? 0;
  const coming: number = Math.max(0, Math.min(summon.count, summon.limit - called, (summon.total ?? Infinity) - spent));
  monster.summoned = spent + coming;
  for (let index: number = 0; index < coming; index += 1) {
    const minion: MonsterState = spawnMonster(world, def, monster.packId, monster.pos, { summonerId: monster.id, scatter: SPAWN.summonScatter, revived: false, level: monster.level });
    minion.aggro = true;
    world.events.push({ type: 'aggro', monsterId: minion.id });
  }
}

function stillBlocked(world: World, monster: MonsterState, foe: Actor, pursuit: Pursuit | null): boolean {
  if (monster.stalledFor === null || monster.stalledFor >= MONSTERS.queuePatience) return false;
  const skill: SkillDef | null = monster.nextSkill ?? world.content.skills.get(monster.def.skill) ?? null;
  if (monster.stance === 'hold') return skill !== null && blockedReason(monster, skill) !== null;
  const room: number = Math.min(MONSTERS.queueRoom, monster.radius * MONSTERS.queueBodies);
  const blocked = (goal: Vec2): boolean => roomAhead(world, monster, facingOf({ x: goal.x - monster.pos.x, z: goal.z - monster.pos.z }), room) < room;
  if (!blocked(foe.pos)) return false;
  if (skill === null || monster.def.behaviour.type !== 'chaser') return true;
  const lane: Vec2 = pursuitGoal(world, pursuit, monster, foe, skill.engageRange);
  return lane === foe.pos || blocked(lane);
}

function trackProgress(monster: MonsterState, dt: number): void {
  const progress: number = distance(monster.lastPos, monster.pos);
  const blocked: boolean = monster.lastTravel > 0 && progress < monster.lastTravel * MONSTERS.stuckFraction;
  monster.stuckTime = blocked ? monster.stuckTime + dt : 0;
  monster.lastPos = { x: monster.pos.x, z: monster.pos.z };
  monster.lastTravel = 0;
  if (monster.stuckTime < MONSTERS.stuckLimit) return;
  monster.stuckTime = 0;
  monster.restTime = MONSTERS.restTime;
  monster.stalledFor = 0;
  monster.path = [];
  monster.repathTimer = 0;
  monster.strafeSign = -monster.strafeSign;
  if (monster.stance === 'retreat') monster.stance = 'hold';
}

function heard(world: World, monster: MonsterState, radius: number): boolean {
  const frame: MonsterFrame | null = monsterFrameOf(world);
  if (frame !== null && !noiseMightReach(world, frame, monster.pos, radius)) return false;
  const near = (pos: Vec2): boolean => distance(monster.pos, pos) <= radius;
  return world.events.some((event: WorldEvent): boolean => {
    if (event.type === 'skill_impact') return event.actorId !== monster.id && near(event.origin);
    if (event.type === 'damage' || event.type === 'death') return near(event.pos);
    return false;
  });
}

function sideOfMonster(monster: MonsterState): Side {
  return { sourceId: monster.id, faction: monster.def.faction };
}

function strikes(world: World, monster: MonsterState, actor: Actor, side: Side = sideOfMonster(monster)): boolean {
  return mayStrike(world, side, actor, monster);
}

function heldFoe(world: World, foeId: number | null): Actor | undefined {
  if (foeId === null) return undefined;
  return findActor(world, foeId) ?? undefined;
}

export function pickFoe(world: World, monster: MonsterState): Actor | null {
  const held: Actor | undefined = heldFoe(world, monster.foeId);
  if (held !== undefined && strikes(world, monster, held)) return held;
  return nearestFoe(world, monster);
}

function foeOf(world: World, monster: MonsterState): Actor | null {
  const foe: Actor | null = pickFoe(world, monster);
  if (foe === null || foe.id !== monster.foeId) monster.foeId = null;
  return foe;
}

function nearestFoe(world: World, monster: MonsterState): Actor | null {
  const side: Side = sideOfMonster(monster);
  let best: Actor | null = null;
  let bestGap: number = Infinity;
  for (const hero of world.heroes) {
    if (!strikes(world, monster, hero, side)) continue;
    const gap: number = distance(monster.pos, hero.pos);
    if (gap >= bestGap) continue;
    best = hero;
    bestGap = gap;
  }
  const frame: MonsterFrame | null = monsterFrameOf(world);
  if (frame !== null && !canFactionFeudMonster(frame, monster.def.faction)) return best;
  const candidates: readonly MonsterState[] = frame === null ? world.monsters : frame.living;
  const reach: number = monster.def.aggroRadius * MONSTERS.feudReach;
  for (const other of candidates) {
    if (fartherThan(monster.pos, other.pos, Math.min(reach, bestGap))) continue;
    const gap: number = distance(monster.pos, other.pos);
    if (gap >= bestGap || gap > reach || !strikes(world, monster, other, side)) continue;
    best = other;
    bestGap = gap;
  }
  return best;
}

function rouse(world: World, monster: MonsterState): void {
  monster.aggro = true;
  world.events.push({ type: 'aggro', monsterId: monster.id });
  aggroPack(world, monster);
}

function fighting(actor: Actor): boolean {
  return actor.kind === 'player' || actor.aggro;
}

function rousedBy(world: World, monster: MonsterState, actor: Actor, radius: number, side: Side): boolean {
  return fighting(actor) && within(monster.pos, actor.pos, radius) && strikes(world, monster, actor, side) && lineOfSight(world.grid, monster.pos, actor.pos);
}

function seesFight(world: World, monster: MonsterState): boolean {
  const radius: number = wakeRadius(monster.def);
  const side: Side = sideOfMonster(monster);
  for (const hero of world.heroes) if (rousedBy(world, monster, hero, radius, side)) return true;
  const frame: MonsterFrame | null = monsterFrameOf(world);
  if (frame !== null && !canFactionFeudMonster(frame, monster.def.faction)) return false;
  const candidates: readonly MonsterState[] = frame === null ? world.monsters : frame.living;
  for (const other of candidates) if (rousedBy(world, monster, other, radius, side)) return true;
  return false;
}

function wake(world: World, monster: MonsterState): boolean {
  const roused: boolean = monster.def.dormant !== null ? heard(world, monster, monster.def.dormant.noiseRadius) : seesFight(world, monster);
  if (roused) rouse(world, monster);
  return roused;
}

function supportSkill(monster: MonsterState): string | null {
  const boss: BossDef | null = monster.def.boss;
  if (boss === null) return monster.def.support;
  return boss.phases[lifePhase(monster, boss)]?.support ?? monster.def.support;
}

function support(world: World, monster: MonsterState): boolean {
  if (openerQueued(monster)) return false;
  const chosen: string | null = supportSkill(monster);
  const skill: SkillDef | undefined = chosen === null ? undefined : world.content.skills.get(chosen);
  if (skill === undefined || blockedReason(monster, skill) !== null) return false;
  if (skill.delivery.type === 'nova' && skill.delivery.side === 'allies' && skill.mend !== null) {
    if (!hasWoundedAlly(world, sideOfMonster(monster), { skill, mend: skill.mend, origin: monster.pos, radius: skill.delivery.radius })) return false;
    startSkill(world, monster, skill, directionOf(monster.facing));
    return true;
  }
  if (skill.delivery.type !== 'revive' || !canPay(monster, skill.delivery)) return false;
  const fallen: MonsterState | undefined = revivable(world, monster.def.faction, skill.delivery, monster.pos)[0];
  if (fallen === undefined) return false;
  startSkill(world, monster, skill, { x: fallen.pos.x - monster.pos.x, z: fallen.pos.z - monster.pos.z });
  return true;
}

function unstrand(world: World, monster: MonsterState, dt: number): void {
  const grid: NavGrid = routedGrid(world.grid);
  if (isWalkable(grid, monster.pos.x, monster.pos.z)) {
    monster.stranded = 0;
    return;
  }
  monster.stranded += dt;
  if (monster.stranded < MONSTERS.strandSeconds) return;
  const way: Vec2 | null = nearestWalkable(grid, monster.pos, MONSTERS.strandReach, (at: Vec2): boolean => sameFloor(world, monster.pos, at));
  if (way === null) return;
  const gap: number = distance(monster.pos, way);
  if (gap <= 0) return;
  const step: number = Math.min(gap, MONSTERS.strandSpeed * dt);
  monster.pos.x += ((way.x - monster.pos.x) / gap) * step;
  monster.pos.z += ((way.z - monster.pos.z) / gap) * step;
  monster.motion = 'stride';
}

function heldAtShell(world: World, monster: MonsterState, moment: MomentState, foe: Actor, dt: number): void {
  monster.leashTime += dt;
  if (monster.leashTime >= LEASH.wait) {
    monster.aggro = false;
    monster.foeId = null;
    monster.returning = true;
    monster.leashTime = 0;
    monster.path = [];
    return;
  }
  const shell: Vec2 = shellPoint(moment, monster);
  if (distance(monster.pos, shell) > LEASH.shellGap) approach(world, monster, shell, dt);
  else face(monster, foe.pos, dt);
}

function loseInterest(world: World, monster: MonsterState): void {
  monster.aggro = false;
  if (!world.heroes.some((hero: Actor): boolean => wardedFrom(world, monster, hero))) return;
  monster.foeId = null;
  monster.returning = true;
  monster.leashTime = 0;
  monster.path = [];
}

function walkHome(world: World, monster: MonsterState, dt: number): void {
  if (homeReached(world, monster)) {
    monster.returning = false;
    monster.path = [];
    return;
  }
  approach(world, monster, monster.home, dt);
}

export function stepMonster(world: World, monster: MonsterState, dt: number, controlDt: number = dt, pursuit: Pursuit | null = null): void {
  monster.motion = 'still';
  stepKnock(routedGrid(world.grid), monster, dt);
  monster.moving = false;
  if (!monster.alive) {
    monster.deadTime += dt;
    return;
  }
  unstrand(world, monster, dt);
  stepTimers(monster, dt, controlDt);
  stepRecovery(world, monster, controlDt);
  monster.calm += dt;
  if (monster.def.regen > 0 && monster.calm >= MONSTERS.mendAfter) monster.life = Math.min(monster.maxLife, monster.life + monster.maxLife * monster.def.regen * dt);
  if (monster.spawnTime > 0) {
    monster.motion = 'rising';
    monster.spawnTime = Math.max(0, monster.spawnTime - dt);
    return;
  }
  if (monster.def.behaviour.type === 'fixed') {
    if (monster.tempo > 0) stepClock(world, monster, dt * monster.tempo);
    return;
  }
  if (heldInUnison(world, monster)) {
    if (!monster.aggro && !monster.returning) wake(world, monster);
    return;
  }
  const local: number = dt * monster.tempo;
  stepAction(world, monster, local);
  trackProgress(monster, dt);
  stepTrail(world, monster);
  if (local <= 0) return;
  const foe: Actor | null = monster.aggro ? foeOf(world, monster) : null;
  if (foe !== null && monster.summonerId === null && monster.def.summon !== null) summonOf(world, monster, monster.def.summon, local);
  if (monster.action !== null || monster.stagger > 0 || beingKnocked(monster)) return;
  if (!monster.aggro) {
    if (world.player.alive) lookTogether(world, monster);
    const roused: boolean = (!monster.returning || shutOut(world, monster, world.player.pos) === null) && wake(world, monster);
    if (!roused && monster.returning) walkHome(world, monster, local);
    else if (!roused && monster.patrol !== undefined) {
      const patrol = monster.patrol;
      if (distance(monster.pos, patrol.outward ? patrol.end : monster.home) < 0.75) {
        patrol.outward = !patrol.outward;
        monster.path = [];
        monster.repathTimer = 0;
      }
      approach(world, monster, patrol.outward ? patrol.end : monster.home, local);
    }
    return;
  }
  monster.returning = false;
  if (foe === null) {
    loseInterest(world, monster);
    return;
  }
  const call: ZonePack | null = alarmTarget(world, monster);
  if (call !== null) {
    if (distance(monster.pos, call) > (monster.def.alarm?.cry ?? 0)) {
      approach(world, monster, call, local);
      return;
    }
    wakePack(world, call);
  }
  if (support(world, monster)) return;
  const shut: MomentState | null = foe.kind === 'player' ? shutOut(world, monster, foe.pos) : null;
  if (shut !== null) {
    heldAtShell(world, monster, shut, foe, local);
    return;
  }
  monster.leashTime = 0;
  if (monster.restTime > 0) {
    monster.restTime = Math.max(0, monster.restTime - local);
    face(monster, foe.pos, local);
    if (monster.stalledFor !== null) monster.stalledFor += local;
    if (monster.restTime === 0 && stillBlocked(world, monster, foe, pursuit)) monster.restTime = local;
    return;
  }
  monster.stalledFor = null;
  const skill: SkillDef | null = chosenSkill(world, monster);
  if (skill === null) return;
  const behaviour = monster.def.behaviour;
  switch (behaviour.type) {
    case 'chaser':
      chase(world, monster, skill, foe, local, pursuit);
      return;
    case 'ranged':
      keepRange(world, monster, behaviour, skill, foe, local, pursuit);
      return;
    case 'stalker':
      stalk(world, monster, behaviour, skill, foe, local, pursuit);
      return;
    case 'swarm':
      swarm(world, monster, behaviour, skill, foe, local, pursuit);
      return;
    case 'ambush':
      lurk(world, monster, behaviour, skill, foe, local, pursuit);
      return;
  }
}

function rotted(monster: MonsterState): boolean {
  return !monster.alive && !monster.yielded && monster.deadTime > MONSTERS.corpseTime;
}

export function removeCorpses(world: World): void {
  if (!world.monsters.some(rotted)) return;
  const kept: MonsterState[] = [];
  for (const monster of world.monsters) {
    if (rotted(monster)) world.events.push({ type: 'monster_remove', monsterId: monster.id });
    else kept.push(monster);
  }
  world.monsters = kept;
}

export function spawnPackNear(world: World, monster: string, count: number, at: Vec2): MonsterState[] {
  const def: MonsterDef | undefined = world.content.monsters.get(monster);
  if (def === undefined || count < 1) return [];
  const packId: number = world.nextPackId;
  world.nextPackId += 1;
  return Array.from({ length: Math.floor(count) }, (): MonsterState => spawnMonster(world, def, packId, at, { summonerId: null, scatter: SPAWN.spawnScatter, revived: false, level: monsterLevel(world) }));
}

export function spawnPacks(world: World): void {
  const extra: number = surgeExtra(world);
  for (const pack of world.zone.packs) {
    if (world.spawnedPacks.includes(pack) || !allHold(world, pack.when)) continue;
    if (pack.waits !== undefined && !world.roused.includes(pack)) continue;
    if (pack.patrol !== undefined && !world.rng.chance(pack.patrol.chance)) {
      world.spawnedPacks.push(pack);
      continue;
    }
    spawnPack(world, pack, extra, false);
  }
}

export function stepSurge(world: World, dt: number): void {
  const rules: SurgeRules | null = world.zone.surge;
  if (rules === null) return;
  if (world.surgeTimer === null) {
    if (world.monsters.some((monster: MonsterState): boolean => monster.alive)) return;
    world.surgeTimer = rules.delay;
    world.events.push({ type: 'surge_cleared', surge: world.surge, delay: world.surgeTimer });
    return;
  }
  world.surgeTimer -= dt;
  if (world.surgeTimer > 0) return;
  world.surgeTimer = null;
  world.surge += 1;
  world.spawnedPacks = [];
  world.rankRun = freshRun();
  world.roused = [];
  world.packReturns = [];
  spawnPacks(world);
  world.events.push({ type: 'surge', surge: world.surge });
}
