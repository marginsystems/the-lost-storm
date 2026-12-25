import { isEmpty } from './world/press-buffer.ts';
import type { BotPlan } from './bot-plan.ts';
import { flaskCommands, junkIndex, letGoCommands, nextPlace, planAttack, releaseCommands, rollCommand, shopCommands, upgradeIndex } from './bot-plan.ts';
import type { ObjectiveDef, PathObjective, QuestDef, SkillDef, SkillTreeNodeDef, ZoneDef, ZoneExit } from './content/types.ts';
import { revealCarried } from './identify.ts';
import { canAllocate } from './progression.ts';
import type { ReadonlyVec2, Vec2 } from './math.ts';
import { DEGREES_TO_RADIANS, distance, dot, normalize, rotate } from './math.ts';
import { isWalkable, lineWalkable } from './nav/grid.ts';
import { allHold, questState } from './world/conditions.ts';
import { exitNeeds } from './world/exits.ts';
import { objectivePaths } from './content/road.ts';
import { gateRoad } from './world/gate-road.ts';
import { currentObjective } from './world/quests.ts';
import { blockedReason, SKILLS } from './world/skills.ts';
import { volleyBolts } from './world/volley.ts';
import type { VolleyBolt } from './world/volley.ts';
import { choicesOpen } from './world/death.ts';
import { stepWorld } from './world/step.ts';
import { fightZones, nearestFight } from './world/moments.ts';
import { heldIn } from './world/bubble.ts';
import { isLeaving } from './world/dialogue.ts';
import { glidesWith } from './world/momentum.ts';
import { harmful, hazardDue, SPIN_DODGE, spinStep, wheelReach } from './bot-spin.ts';
import { heldAtLine, holdersOf, strikeWaiting } from './world/count.ts';
import { markRow } from './world/hazards.ts';
import { anyUpgradeReady } from './world/flask-tiers.ts';
import { hotGround, worthTheBurn } from './bot-ground.ts';
import type { BotWay } from './bot-way.ts';
import { BOT_WAY, nextCorner, wayLeft, wholeWay } from './bot-way.ts';
import { playerMayStrike } from './world/factions.ts';
import { hostileFrom } from './world/heroes.ts';
import type { ActionState, Actor, Command, EchoState, ItemInstance, HazardState, MomentState, MonsterState, NpcState, PlayerState, World, WorldEvent } from './world/types.ts';

export const BOT = {
  step: 1 / 30,
  walkLimit: 90,
  talkLimit: 60,
  talksPerVisit: 4,
  shopRounds: 8,
  fightLimit: 300,
  bubbleKeep: 0.8,
  questLimit: 900,
  arrive: 0.6,
  threat: 9,
  novaCrowd: 2,
  novaReach: 4,
  boltGap: 5,
  idleRepeat: 0.4,
  maxLines: 60,
  dodgeMargin: 0.6,
  dodgeAngles: 16,
  dodgeReach: [2.5, 4, 6, 8, 11],
  coolReach: SPIN_DODGE.cool,
  meleeReach: 1.5,
  bodyEpsilon: 1e-6,
  retreatReach: 5,
  retreatAngles: [0, 35, -35, 70, -70, 110, -110],
  stall: 12,
  ignoreFor: 240,
  stallMove: 1.5,
  retreat: { range: { burst: 0.7, every: 3 }, kite: { burst: 0.7, every: 1.4 } },
} as const;

export interface BotReport {
  readonly completed: readonly string[];
  readonly stuck: string | null;
  readonly seconds: number;
  readonly deaths: number;
}

export interface BotHabits {
  readonly dodges: boolean;
  readonly reaction: number;
}

export const CAREFUL: BotHabits = { dodges: true, reaction: 0 };

export type BotWatch = (events: readonly WorldEvent[]) => void;

export type BotOrders = (commands: readonly Command[]) => void;

export interface Bot {
  readonly world: World;
  readonly events: WorldEvent[];
  readonly habits: BotHabits;
  readonly watch: BotWatch | null;
  readonly plan: BotPlan | null;
  deaths: number;
  bagChanged: boolean;
  retreatUntil: number;
  retreatReady: number;
  progressAt: number;
  fightAt: number;
  focus: number;
  progressPos: Vec2;
  readonly ignored: Map<number, number>;
  readonly discarded: Set<number>;
  orders: BotOrders | null;
}

export function createBot(world: World, habits: BotHabits = CAREFUL, watch: BotWatch | null = null, plan: BotPlan | null = null): Bot {
  return { world, events: [], habits, watch, plan, deaths: 0, bagChanged: false, retreatUntil: 0, retreatReady: 0, progressAt: world.time, fightAt: -Infinity, focus: -1, progressPos: { x: world.player.pos.x, z: world.player.pos.z }, ignored: new Map<number, number>(), discarded: new Set<number>(), orders: null };
}

function planned(bot: Bot, commands: readonly Command[]): Command[] {
  const plan: BotPlan | null = bot.plan;
  const world: World = bot.world;
  if (plan === null) {
    const first: SkillTreeNodeDef | null = firstPlace(world);
    return first === null ? [...commands] : [...commands, { type: 'allocate', node: first.id }];
  }
  const steered: boolean = commands.some((command: Command): boolean => command.type === 'steer');
  const extra: Command[] = [...flaskCommands(world, plan), ...shopCommands(world), ...(steered ? [] : releaseCommands(world, bot.focus, plan.keepGap))];
  const place: string | null = nextPlace(world.content, plan, world.player.allocated, world.player.skillPoints);
  if (place !== null) extra.push({ type: 'allocate', node: place });
  if (plan.loot && bot.bagChanged && world.player.action === null) {
    const upgrade: number | null = upgradeIndex(world, plan);
    const junk: number | null = upgrade === null ? junkIndex(world, plan) : null;
    if (upgrade !== null) extra.push({ type: 'equip', inventoryIndex: upgrade });
    else if (junk !== null) {
      const item: ItemInstance | null = world.player.inventory[junk] ?? null;
      if (item !== null) bot.discarded.add(item.uid);
      extra.push({ type: 'drop', inventoryIndex: junk });
    }
    else bot.bagChanged = false;
  }
  return [...commands, ...extra];
}

function pause(bot: Bot, seconds: number): void {
  for (let waited: number = 0; waited < seconds; waited += BOT.step) tick(bot, []);
}

export function botStep(bot: Bot, commands: readonly Command[]): WorldEvent[] {
  return tick(bot, commands);
}

export function botPause(bot: Bot, seconds: number): void {
  pause(bot, seconds);
}

function firstPlace(world: World): SkillTreeNodeDef | null {
  const player = world.player;
  if (player.skillPoints <= 0) return null;
  const open: readonly SkillTreeNodeDef[] = world.content.skillTree.filter((node: SkillTreeNodeDef): boolean => canAllocate(world.content, player.allocated, player.skillPoints, node.id));
  return open.find((node: SkillTreeNodeDef): boolean => node.unlock !== null) ?? open[0] ?? null;
}

function tick(bot: Bot, commands: readonly Command[]): WorldEvent[] {
  const reading: number = bot.plan?.lineSeconds ?? 0;
  if (reading > 0 && commands.some((command: Command): boolean => command.type === 'advance')) pause(bot, reading);
  const chosen: readonly Command[] = planned(bot, commands);
  bot.orders?.(chosen);
  const events: WorldEvent[] = stepWorld(bot.world, choicesOpen(bot.world) ? [...chosen, { type: 'respawn', choice: 'checkpoint' }] : chosen, BOT.step);
  const player = bot.world.player;
  if (distance(player.pos, bot.progressPos) > BOT.stallMove) {
    bot.progressPos = { x: player.pos.x, z: player.pos.z };
    bot.progressAt = bot.world.time;
  }
  for (const event of events) {
    if (event.type === 'damage' && (event.sourceId === bot.focus || event.targetId === bot.focus)) bot.progressAt = bot.world.time;
    if (event.type === 'death' && event.actorId === player.id) bot.deaths += 1;
    if ((event.type === 'pickup' || event.type === 'level_up') && event.hero === player.id) bot.bagChanged = true;
  }
  if (bot.bagChanged) revealCarried(bot.world);
  bot.events.push(...events);
  bot.watch?.(events);
  return events;
}

function gliding(world: World): boolean {
  const action: ActionState | null = world.player.action;
  return world.player.alive && action !== null && action.phase !== 'recovery' && glidesWith(action.skill.press);
}

function free(world: World): boolean {
  return world.player.alive && world.player.action === null && isEmpty(world.player.buffered);
}

function within(world: World, spot: ReadonlyVec2, share: number): boolean {
  const bubble: MomentState | null = heldIn(world, world.player.pos);
  return bubble === null || distance(spot, bubble.pos) <= bubble.def.radius * share;
}

function threats(world: World, ignored: ReadonlyMap<number, number> = new Map<number, number>()): MonsterState[] {
  return world.monsters.filter((monster: MonsterState): boolean => (ignored.get(monster.id) ?? 0) <= world.time && playerMayStrike(world, monster) && within(world, monster.pos, 1) && (monster.aggro ? monster.foeId === null || monster.foeId === world.player.id || distance(monster.pos, world.player.pos) <= BOT.threat : monster.def.dormant === null && distance(monster.pos, world.player.pos) <= BOT.threat));
}

function nearest(world: World, monsters: readonly MonsterState[]): MonsterState | null {
  let best: MonsterState | null = null;
  let bestGap: number = Infinity;
  for (const monster of monsters) {
    const gap: number = distance(monster.pos, world.player.pos);
    if (gap < bestGap) {
      bestGap = gap;
      best = monster;
    }
  }
  return best;
}

function ready(world: World, slot: number): SkillDef | null {
  const skill: SkillDef | undefined = world.player.skills[slot] ?? undefined;
  if (skill === undefined) return null;
  return blockedReason(world.player, skill) === null ? skill : null;
}

function attack(world: World, target: MonsterState, crowd: readonly MonsterState[]): Command {
  const gap: number = distance(target.pos, world.player.pos);
  const close: number = crowd.filter((monster: MonsterState): boolean => distance(monster.pos, world.player.pos) <= BOT.novaReach).length;
  if (close >= BOT.novaCrowd && ready(world, 1) !== null) return { type: 'skill', slot: 1, aim: target.pos, targetId: null };
  if (gap > BOT.boltGap && ready(world, 2) !== null) return { type: 'skill', slot: 2, aim: target.pos, targetId: null };
  return { type: 'skill', slot: 0, aim: target.pos, targetId: target.id };
}

function struck(hero: PlayerState, skill: SkillDef, origin: ReadonlyVec2, direction: ReadonlyVec2, target: ReadonlyVec2 | null, pos: ReadonlyVec2): boolean {
  const reach: number = hero.radius + BOT.dodgeMargin;
  const offset: Vec2 = { x: pos.x - origin.x, z: pos.z - origin.z };
  const gap: number = Math.hypot(offset.x, offset.z);
  const delivery = skill.delivery;
  switch (delivery.type) {
    case 'nova':
      return gap <= delivery.radius + reach;
    case 'arc': {
      const spread: number = Math.cos(Math.min(Math.PI, (delivery.arcDegrees / 2) * DEGREES_TO_RADIANS + BOT.dodgeMargin / Math.max(1, gap)));
      return gap <= delivery.reach + reach && (gap <= reach || dot(normalize(offset, direction), direction) >= spread);
    }
    case 'mark':
      return markRow(target ?? origin, direction, delivery.count, delivery.spacing).some((mark: Vec2): boolean => Math.hypot(pos.x - mark.x, pos.z - mark.z) <= delivery.radius + reach);
    case 'field': {
      const mark: ReadonlyVec2 = target ?? origin;
      return Math.hypot(pos.x - mark.x, pos.z - mark.z) <= delivery.radius + reach;
    }
    case 'projectile':
      return volleyBolts(delivery).some((bolt: VolleyBolt): boolean => {
        const lane: Vec2 = rotate(direction, bolt.degrees * DEGREES_TO_RADIANS);
        const along: number = dot(offset, lane);
        const across: number = Math.abs(offset.x * lane.z - offset.z * lane.x);
        return along >= 0 && along <= delivery.range + SKILLS.projectileOrigin + delivery.radius + reach && across <= delivery.radius + reach;
      });
    case 'area': {
      if (delivery.pulse === 0 && !delivery.opening) return false;
      if (delivery.length > 0) {
        const along: number = dot(offset, direction);
        return along >= delivery.range - reach && along <= delivery.range + delivery.length + reach && Math.abs(offset.x * direction.z - offset.z * direction.x) <= delivery.radius + reach;
      }
      const centre: ReadonlyVec2 = delivery.anchor === 'caster' ? origin : (target ?? origin);
      return Math.hypot(pos.x - centre.x, pos.z - centre.z) <= delivery.radius + reach;
    }
    case 'beam': {
      const along: number = dot(offset, direction);
      return along >= 0 && along <= delivery.range + reach && Math.abs(offset.x * direction.z - offset.z * direction.x) <= delivery.width / 2 + reach;
    }
    case 'chain':
      return gap <= delivery.range + delivery.jumps * delivery.jumpRange + reach;
    case 'blink': {
      const arrival: ReadonlyVec2 = target ?? origin;
      return delivery.radius > 0 && Math.hypot(pos.x - arrival.x, pos.z - arrival.z) <= delivery.radius + reach;
    }
    case 'dash':
    case 'revive':
    case 'summon':
      return false;
  }
  return false;
}

function threatened(hero: PlayerState, actor: Actor, pos: ReadonlyVec2, reaction: number): boolean {
  const action = actor.action;
  if (!actor.alive || action === null || action.phase !== 'windup' || action.windup - action.timeLeft < reaction) return false;
  const origin: ReadonlyVec2 = action.skill.leap === null ? actor.pos : (action.target ?? actor.pos);
  return struck(hero, action.skill, origin, action.direction, action.target, pos);
}

function blowComing(world: World, pos: ReadonlyVec2, reaction: number, hero: PlayerState): boolean {
  const reach: number = hero.radius + BOT.dodgeMargin;
  if (world.hazards.some((hazard: HazardState): boolean => hostileFrom(world, hero, hazard.team, hazard.ownerId) && Math.hypot(pos.x - hazard.pos.x, pos.z - hazard.pos.z) <= hazard.radius + reach)) return true;
  return struckSoon(world, pos, reaction, hero);
}

export function botInDanger(world: World, pos: ReadonlyVec2, reaction: number = 0, hero: PlayerState = world.player): boolean {
  return hotGround(world, pos, hero) || blowComing(world, pos, reaction, hero);
}

function struckSoon(world: World, pos: ReadonlyVec2, reaction: number, hero: PlayerState): boolean {
  if (world.echoes.some((echo: EchoState): boolean => hostileFrom(world, hero, echo.team, echo.ownerId) && struck(hero, echo.skill, echo.origin, echo.direction, echo.target, pos))) return true;
  if (world.monsters.some((monster: MonsterState): boolean => threatened(hero, monster, pos, reaction))) return true;
  return world.heroes.some((other: PlayerState): boolean => other !== hero && other.party !== hero.party && threatened(hero, other, pos, reaction));
}

function spinBlowComing(world: World, pos: ReadonlyVec2, reaction: number): boolean {
  const reach: number = world.player.radius + BOT.dodgeMargin;
  if (world.hazards.some((hazard: HazardState): boolean => harmful(hazard) && hazardDue(world, hazard, pos, reach, reaction))) return true;
  return struckSoon(world, pos, reaction, world.player);
}

export function spinInDanger(world: World, pos: ReadonlyVec2, reaction: number = 0): boolean {
  return hotGround(world, pos) || spinBlowComing(world, pos, reaction);
}

function spinSafe(world: World, spot: ReadonlyVec2): boolean {
  const reach: number = world.player.radius + BOT.dodgeMargin;
  return within(world, spot, BOT.bubbleKeep) && !hotGround(world, spot) && !world.hazards.some((hazard: HazardState): boolean => harmful(hazard) && distance(spot, hazard.pos) <= hazard.radius + reach) && !struckSoon(world, spot, 0, world.player);
}

function spinRefuge(world: World, pack: readonly MonsterState[], heatOnly: boolean): Vec2 | null {
  const action: ActionState | null = world.player.action;
  if (action === null) return null;
  return spinStep(world, pack, wheelReach(action.skill), (spot: ReadonlyVec2): boolean => spinSafe(world, spot), heatOnly);
}

function finishesHere(world: World, target: MonsterState): boolean {
  const swing: SkillDef | null = world.player.action?.skill ?? world.player.skills[0] ?? null;
  if (swing === null) return false;
  return worthTheBurn(world, target, swing, gliding(world) ? wheelReach(swing) : swing.engageRange);
}

function attackReach(world: World): number {
  return world.player.skills[0]?.engageRange ?? BOT.meleeReach;
}

function keepsInReach(world: World, target: MonsterState, spot: ReadonlyVec2): boolean {
  return distance(spot, target.pos) - target.radius <= attackReach(world);
}

function clearOfBodies(world: World, from: ReadonlyVec2, to: ReadonlyVec2): boolean {
  const run: Vec2 = { x: to.x - from.x, z: to.z - from.z };
  const length: number = Math.max(Math.hypot(run.x, run.z), BOT.bodyEpsilon);
  return world.monsters.every((monster: MonsterState): boolean => {
    if (!monster.alive) return true;
    const along: number = Math.min(length, Math.max(0, ((monster.pos.x - from.x) * run.x + (monster.pos.z - from.z) * run.z) / length));
    const near: Vec2 = { x: from.x + (run.x / length) * along, z: from.z + (run.z / length) * along };
    return distance(near, monster.pos) > monster.radius + world.player.radius;
  });
}

function refuge(world: World, target: MonsterState, heatOnly: boolean, byFacing: boolean): Vec2 | null {
  const from: Vec2 = world.player.pos;
  let fallback: Vec2 | null = null;
  for (const reach of heatOnly ? BOT.coolReach : BOT.dodgeReach) {
    for (let step: number = 0; step < BOT.dodgeAngles; step += 1) {
      const offset: number = Math.ceil(step / 2) * (step % 2 === 0 ? 1 : -1);
      const angle: number = byFacing ? Math.PI / 2 - world.player.facing + (offset / BOT.dodgeAngles) * Math.PI * 2 : (step / BOT.dodgeAngles) * Math.PI * 2;
      const spot: Vec2 = { x: from.x + Math.cos(angle) * reach, z: from.z + Math.sin(angle) * reach };
      if (!isWalkable(world.grid, spot.x, spot.z) || !lineWalkable(world.grid, from, spot) || !within(world, spot, BOT.bubbleKeep) || botInDanger(world, spot) || !clearOfBodies(world, from, spot)) continue;
      if (keepsInReach(world, target, spot)) return spot;
      fallback ??= spot;
    }
  }
  return heatOnly ? null : fallback;
}

function retreatSpot(world: World, from: ReadonlyVec2, bounded: boolean = true): Vec2 | null {
  const here: Vec2 = world.player.pos;
  const away: Vec2 = normalize({ x: here.x - from.x, z: here.z - from.z }, { x: 1, z: 0 });
  for (const degrees of BOT.retreatAngles) {
    const way: Vec2 = rotate(away, degrees * DEGREES_TO_RADIANS);
    const spot: Vec2 = { x: here.x + way.x * BOT.retreatReach, z: here.z + way.z * BOT.retreatReach };
    if (isWalkable(world.grid, spot.x, spot.z) && lineWalkable(world.grid, here, spot) && (!bounded || within(world, spot, BOT.bubbleKeep))) return spot;
  }
  return bounded ? retreatSpot(world, from, false) : null;
}

function retreating(bot: Bot, hostile: readonly MonsterState[]): boolean {
  const world: World = bot.world;
  const plan: BotPlan | null = bot.plan;
  if (plan === null || plan.style === 'stand' || !free(world)) return false;
  const close: MonsterState | null = nearest(world, hostile.filter((monster: MonsterState): boolean => distance(monster.pos, world.player.pos) - monster.radius < plan.keepGap));
  if (close === null) return false;
  const habit = BOT.retreat[plan.style];
  if (world.time >= bot.retreatReady) {
    bot.retreatUntil = world.time + habit.burst;
    bot.retreatReady = world.time + habit.every;
  }
  if (world.time >= bot.retreatUntil) return false;
  const spot: Vec2 | null = retreatSpot(world, close.pos);
  if (spot === null) return false;
  tick(bot, [{ type: 'move', held: false, dest: spot }]);
  return true;
}

export function aimAt(world: World, hostile: readonly MonsterState[], wanted: readonly MonsterState[]): MonsterState | null {
  const held: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.def.boss !== null && heldAtLine(world, monster));
  const holders: MonsterState[] = held === undefined ? [] : holdersOf(world, held);
  const open: MonsterState[] = holders.filter((monster: MonsterState): boolean => !strikeWaiting(world, monster));
  const holder: MonsterState | null = nearest(world, open.length > 0 ? open : holders);
  if (holder !== null) return holder;
  const foes: MonsterState[] = hostile.filter((monster: MonsterState): boolean => monster.def.behaviour.type !== 'fixed');
  return nearest(world, foes.length > 0 ? foes : wanted.length > 0 ? wanted : hostile);
}

function dodgeCommands(world: World, spot: Vec2 | null, roll: Command | null): Command[] {
  const step: Command[] = spot === null ? [] : [roll ?? { type: 'move', held: false, dest: spot }];
  if (free(world)) return step;
  if (spot !== null && gliding(world)) return [{ type: 'steer', aim: spot }];
  const letGo: Command[] = letGoCommands(world);
  return letGo.length === 0 ? [] : [...letGo, ...step];
}

function fightStep(bot: Bot, prefer: string | null): boolean {
  const world: World = bot.world;
  const hostile: MonsterState[] = threats(world, bot.ignored);
  const wanted: MonsterState[] = prefer === null ? [] : world.monsters.filter((monster: MonsterState): boolean => monster.alive && monster.def.id === prefer && (bot.ignored.get(monster.id) ?? 0) <= world.time);
  const target: MonsterState | null = aimAt(world, hostile, wanted);
  if (target === null) return false;
  if (world.time - bot.fightAt > BOT.step * 2 || bot.focus !== target.id) bot.progressAt = world.time;
  bot.fightAt = world.time;
  bot.focus = target.id;
  if (world.player.alive && world.time - bot.progressAt > BOT.stall) {
    bot.ignored.set(target.id, world.time + BOT.ignoreFor);
    bot.progressAt = world.time;
    const spot: Vec2 | null = retreatSpot(world, target.pos);
    if (spot !== null) tick(bot, [{ type: 'move', held: false, dest: spot }]);
    return spot !== null;
  }
  if (bot.habits.dodges && gliding(world) && spinInDanger(world, world.player.pos, bot.habits.reaction)) {
    const heatOnly: boolean = !spinBlowComing(world, world.player.pos, bot.habits.reaction);
    const spot: Vec2 | null = heatOnly && finishesHere(world, target) ? null : spinRefuge(world, hostile, heatOnly);
    if (spot !== null || !heatOnly) {
      tick(bot, spot === null ? [] : [{ type: 'steer', aim: spot }]);
      return true;
    }
  }
  const bossFight: boolean = bot.habits.dodges && hostile.some((foe: MonsterState): boolean => foe.def.boss !== null);
  const reactiveRoll: boolean = bot.plan === null && bossFight;
  if (bot.habits.dodges && world.player.alive && !gliding(world) && botInDanger(world, world.player.pos, bot.habits.reaction)) {
    const heatOnly: boolean = !blowComing(world, world.player.pos, bot.habits.reaction, world.player);
    const finishing: boolean = heatOnly && finishesHere(world, target);
    const moving: boolean = !finishing && world.player.intent.type === 'move' && !botInDanger(world, world.player.intent.dest);
    const spot: Vec2 | null = moving || finishing ? null : refuge(world, target, heatOnly, bossFight || bot.plan === null);
    if (moving || spot !== null || !heatOnly) {
      const roll: Command | null = spot === null || heatOnly || !(bot.plan?.rolls ?? reactiveRoll) ? null : rollCommand(world, spot);
      tick(bot, reactiveRoll && roll !== null ? [roll] : dodgeCommands(world, spot, roll));
      return true;
    }
  }
  if (reactiveRoll && world.player.intent.type === 'move' && !keepsInReach(world, target, world.player.pos) && hostile.some((foe: MonsterState): boolean => foe.action?.phase === 'windup')) {
    tick(bot, []);
    return true;
  }
  if (retreating(bot, hostile)) return true;
  tick(bot, free(world) ? (bot.plan === null ? [attack(world, target, hostile)] : planAttack(world, bot.plan, target, hostile)) : []);
  return true;
}

export function botFight(bot: Bot, done: () => boolean, prefer: string | null): boolean {
  const steps: number = Math.round(BOT.fightLimit / BOT.step);
  for (let step: number = 0; step < steps; step += 1) {
    if (done()) return true;
    if (!fightStep(bot, prefer)) tick(bot, []);
    if (prefer === null && threats(bot.world, bot.ignored).length === 0 && bot.world.player.alive) return done();
  }
  return done();
}

function botClearMoment(bot: Bot, done: () => boolean): boolean {
  const zone: string | undefined = fightZones(bot.world.content)[0];
  if (zone === undefined || !botTravelTo(bot, zone)) return false;
  const steps: number = Math.round(BOT.fightLimit / BOT.step);
  for (let step: number = 0; step < steps; step += 1) {
    if (done()) return true;
    const moment: MomentState | null = nearestFight(bot.world);
    if (moment === null || moment.phase === 'mark') tick(bot, []);
    else if (moment.phase === 'dormant') tick(bot, [{ type: 'move', held: false, dest: moment.pos }]);
    else if (!fightStep(bot, null)) tick(bot, []);
  }
  return done();
}

export function botWalkTo(bot: Bot, zone: string, point: Vec2, radius: number): boolean {
  const world: World = bot.world;
  let sinceOrder: number = BOT.idleRepeat;
  let way: BotWay | null = null;
  let corner: Vec2 | null = null;
  let least: number = Infinity;
  for (let waited: number = 0; waited < BOT.walkLimit; waited += BOT.step) {
    if (world.zone.id !== zone) return false;
    if (world.player.alive && distance(world.player.pos, point) <= radius) return true;
    if (threats(world, bot.ignored).length > 0) {
      fightStep(bot, null);
      sinceOrder = BOT.idleRepeat;
      way = null;
      continue;
    }
    sinceOrder += BOT.step;
    const order: boolean = free(world) && (sinceOrder >= BOT.idleRepeat || world.player.intent.type === 'idle');
    if (order) {
      sinceOrder = 0;
      way ??= wholeWay(world.grid, world.player.pos, point);
      corner = nextCorner(way, world.player.pos);
      const left: number = wayLeft(way, world.player.pos);
      if (left < least - BOT_WAY.headway) {
        least = left;
        waited = 0;
      }
    }
    tick(bot, order ? [{ type: 'move', held: false, dest: corner ?? point }] : []);
  }
  return false;
}

function passable(world: World, exit: ZoneExit): boolean {
  return allHold(world, exitNeeds(world.content, exit));
}

export function botRoute(world: World, target: string): ZoneExit[] | null {
  const routes: Map<string, ZoneExit[]> = new Map<string, ZoneExit[]>([[world.zone.id, []]]);
  const queue: string[] = [world.zone.id];
  while (queue.length > 0) {
    const here: string | undefined = queue.shift();
    const zone: ZoneDef | undefined = here === undefined ? undefined : world.content.zones.get(here);
    const route: ZoneExit[] | undefined = here === undefined ? undefined : routes.get(here);
    if (zone === undefined || route === undefined) continue;
    if (zone.id === target) return route;
    for (const exit of zone.exits) {
      if (routes.has(exit.to) || !passable(world, exit)) continue;
      routes.set(exit.to, [...route, exit]);
      queue.push(exit.to);
    }
  }
  return null;
}

function through(bot: Bot, exit: ZoneExit): boolean {
  const world: World = bot.world;
  const from: string = world.zone.id;
  if (!botWalkTo(bot, from, exit, exit.radius + BOT.threat)) return false;
  const steps: number = Math.round(BOT.walkLimit / BOT.step);
  let sinceOrder: number = BOT.idleRepeat;
  for (let step: number = 0; step < steps; step += 1) {
    if (world.zone.id === exit.to) return true;
    if (world.zone.id !== from) return false;
    sinceOrder += BOT.step;
    const order: boolean = free(world) && (sinceOrder >= BOT.idleRepeat || world.player.intent.type !== 'travel');
    if (order) sinceOrder = 0;
    tick(bot, order ? [{ type: 'travel', exit: exit.id }] : []);
  }
  return false;
}

export function botShop(bot: Bot): boolean {
  const world: World = bot.world;
  if (world.zone.kind !== 'town' || !anyUpgradeReady(world.content, world.player)) return false;
  const npc: NpcState | undefined = world.npcs.find((candidate: NpcState): boolean => candidate.def.service === 'vendor' && !isLeaving(world, candidate));
  if (npc === undefined) return false;
  const steps: number = Math.round(BOT.talkLimit / BOT.step);
  let sinceOrder: number = BOT.idleRepeat;
  for (let step: number = 0; step < steps && world.service?.kind !== 'vendor'; step += 1) {
    if (talking(world)) {
      tick(bot, [{ type: 'advance' }]);
      continue;
    }
    sinceOrder += BOT.step;
    const order: boolean = free(world) && (sinceOrder >= BOT.idleRepeat || world.player.intent.type !== 'talk');
    if (order) sinceOrder = 0;
    tick(bot, order ? [{ type: 'talk', npcId: npc.id }] : []);
  }
  if (world.service?.kind !== 'vendor') return false;
  for (let buy: number = 0; buy < world.player.flasks.length * BOT.shopRounds && anyUpgradeReady(world.content, world.player); buy += 1) tick(bot, shopCommands(world));
  tick(bot, [{ type: 'trade', action: { type: 'close' } }]);
  return true;
}

export function botTravelTo(bot: Bot, target: string): boolean {
  for (let hop: number = 0; hop <= bot.world.content.zones.size; hop += 1) {
    botShop(bot);
    if (bot.world.zone.id === target) return true;
    const next: ZoneExit | undefined = botRoute(bot.world, target)?.[0];
    if (next === undefined || !through(bot, next)) return false;
  }
  return bot.world.zone.id === target;
}

function talking(world: World): boolean {
  return world.dialogue !== null;
}

export function botTalk(bot: Bot, npcId: string): boolean {
  const world: World = bot.world;
  const npc: NpcState | undefined = world.npcs.find((candidate: NpcState): boolean => candidate.def.id === npcId && !isLeaving(world, candidate));
  if (npc === undefined) return false;
  const steps: number = Math.round(BOT.talkLimit / BOT.step);
  let sinceOrder: number = BOT.idleRepeat;
  for (let step: number = 0; step < steps && !talking(world); step += 1) {
    sinceOrder += BOT.step;
    const order: boolean = free(world) && (sinceOrder >= BOT.idleRepeat || world.player.intent.type !== 'talk');
    if (order) sinceOrder = 0;
    tick(bot, order ? [{ type: 'talk', npcId: npc.id }] : []);
  }
  if (!talking(world)) return false;
  for (let line: number = 0; line < BOT.maxLines && talking(world); line += 1) tick(bot, [{ type: 'advance' }]);
  return !talking(world);
}

function botHearOut(bot: Bot, npcId: string, done: () => boolean): boolean {
  for (let talk: number = 0; talk < BOT.talksPerVisit; talk += 1) {
    if (!botTalk(bot, npcId)) return false;
    if (done()) return true;
  }
  return false;
}

function zoneOfNpc(world: World, npcId: string): string | null {
  if (world.npcs.some((npc: NpcState): boolean => npc.def.id === npcId && !isLeaving(world, npc))) return world.zone.id;
  for (const zone of world.content.zones.values()) {
    if (zone.npcs.some((placed): boolean => placed.npc === npcId && allHold(world, placed.when))) return zone.id;
  }
  return null;
}

function zoneOfMonster(world: World, monsterId: string): string | null {
  for (const zone of world.content.zones.values()) {
    if (zone.packs.some((pack): boolean => pack.members.some((member): boolean => member.monster === monsterId))) return zone.id;
  }
  return null;
}

export function botObjective(bot: Bot, quest: QuestDef, goal: ObjectiveDef): boolean {
  const world: World = bot.world;
  const objective: PathObjective | undefined = objectivePaths(goal).find((path: PathObjective): boolean => allHold(world, path.when));
  if (objective === undefined) return false;
  const done = (): boolean => currentObjective(world, quest)?.id !== goal.id;
  let finished: boolean;
  switch (objective.type) {
    case 'talk': {
      const zone: string | null = zoneOfNpc(world, objective.npc);
      finished = zone !== null && botTravelTo(bot, zone) && botHearOut(bot, objective.npc, done);
      break;
    }
    case 'reach':
      finished = botTravelTo(bot, objective.zone) && botWalkTo(bot, objective.zone, objective, Math.max(BOT.arrive, objective.radius * 0.5)) && done();
      break;
    case 'defeat': {
      const zone: string | null = zoneOfMonster(world, objective.monster);
      finished = zone !== null && botTravelTo(bot, zone) && botFight(bot, done, objective.monster);
      break;
    }
    case 'moment':
      finished = botClearMoment(bot, done);
      break;
  }
  return finished;
}

export function botPlay(bot: Bot): BotReport {
  const world: World = bot.world;
  const limit: number = world.time + BOT.questLimit * world.content.quests.size;
  let stuck: string | null = null;
  while (stuck === null && world.time < limit) {
    const quest: QuestDef | undefined = [...world.content.quests.values()].find((candidate: QuestDef): boolean => questState(world, candidate.id) === 'active' && gateRoad(world, candidate) === null && allHold(world, currentObjective(world, candidate)?.when ?? []));
    if (quest === undefined) break;
    const objective: ObjectiveDef | null = currentObjective(world, quest);
    if (objective === null) break;
    if (!botObjective(bot, quest, objective)) stuck = `${quest.id}.${objective.id}`;
  }
  const completed: string[] = [...world.content.quests.values()].filter((quest: QuestDef): boolean => questState(world, quest.id) === 'done').map((quest: QuestDef): string => quest.id);
  return { completed, stuck, seconds: world.time, deaths: bot.deaths };
}
