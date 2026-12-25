import type { HintDef, HintDone, HintPanel, HintsDef, HintTrigger, WhenIgnored } from './content/hints.ts';
import { isUnidentified } from './identify.ts';
import { slotOf } from './items.ts';
import type { FlaskResource } from './content/flasks.ts';
import { distance } from './math.ts';
import type { Vec2 } from './math.ts';
import { objectiveTarget } from './world/objective.ts';
import { questState } from './world/conditions.ts';
import type { ObjectiveTarget } from './world/objective.ts';
import { insideAwakeMoment, insideChestMoment, strayedFromFight } from './world/moments.ts';
import { anyUpgradeReady } from './world/flask-tiers.ts';
import type { FlaskState, GroundItem, ItemInstance, MonsterState, World, WorldEvent } from './world/types.ts';

export const HINTS = { maxShowSeconds: 14 } as const;

const ERRANDS: ReadonlySet<HintDone['type']> = new Set<HintDone['type']>(['talked', 'panel', 'equipped', 'allocated', 'flask_upgraded']);

export interface HintState {
  seen: Set<string>;
  active: string | null;
  anchor: Vec2;
  talked: boolean;
  zoneChanged: boolean;
  pickedUp: boolean;
  drank: Set<FlaskResource>;
  upgraded: boolean;
  won: boolean;
  readonly skillsUsed: Set<string>;
  allocatedBase: number;
  equippedUids: ReadonlySet<number>;
  visibleFor: number;
  lastTime: number;
  calm: boolean;
  readonly passedOver: Map<string, Vec2>;
  readonly resting: Set<string>;
  readonly shownFor: Map<string, number>;
}

export interface HintInput {
  readonly events: readonly WorldEvent[];
  readonly open: ReadonlySet<HintPanel>;
  readonly enabled: boolean;
  readonly onScreen?: boolean;
  readonly fighting?: boolean;
}

export type HintChange = { readonly type: 'show'; readonly hint: HintDef } | { readonly type: 'hide'; readonly hint: HintDef; readonly done: boolean; readonly achieved: boolean };

function wornUids(world: World): number[] {
  return Object.values(world.player.equipped).flatMap((item: ItemInstance | null): number[] => (item === null ? [] : [item.uid]));
}

export function createHintState(seen: Iterable<string>): HintState {
  return { seen: new Set<string>(seen), active: null, anchor: { x: 0, z: 0 }, talked: false, zoneChanged: false, pickedUp: false, drank: new Set<FlaskResource>(), upgraded: false, won: false, skillsUsed: new Set<string>(), allocatedBase: 0, equippedUids: new Set<number>(), visibleFor: 0, lastTime: 0, calm: false, passedOver: new Map<string, Vec2>(), resting: new Set<string>(), shownFor: new Map<string, number>() };
}

export function seedVeteran(defs: HintsDef, state: HintState, world: World): void {
  if (world.player.level <= 1 && world.player.kills === 0 && !Object.keys(world.player.quests).some((quest: string): boolean => questState(world, quest) === 'done')) return;
  for (const hint of defs.hints) {
    if (hint.forNewPlayers) state.seen.add(hint.id);
  }
}

function near(world: World, range: number, point: Vec2): boolean {
  return distance(world.player.pos, point) <= range;
}

function lifeFraction(world: World): number {
  return world.player.stats.maxLife > 0 ? world.player.life / world.player.stats.maxLife : 1;
}

function canDrink(world: World, resource: FlaskResource | null): boolean {
  return resource === null || world.player.flasks.some((flask: FlaskState): boolean => flask.def.resource === resource && flask.charges >= flask.def.chargesPerUse);
}

function threatened(world: World, range: number): boolean {
  return world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.aggro && near(world, range, monster.pos));
}

function quiet(world: World, range: number): boolean {
  return world.dialogue === null && !threatened(world, range);
}

export function rememberedSeen(defs: HintsDef, seen: Iterable<string>): string[] {
  const fleeting: ReadonlySet<string> = new Set<string>(defs.hints.filter((hint: HintDef): boolean => hint.perSession).map((hint: HintDef): string => hint.id));
  return [...seen].filter((id: string): boolean => !fleeting.has(id));
}

function gearInBag(world: World): boolean {
  return world.player.inventory.some((item: ItemInstance | null): boolean => item !== null && slotOf(world.content, item) !== null && !isUnidentified(item));
}

function triggered(trigger: HintTrigger, world: World, objective: ObjectiveTarget | null): boolean {
  const player = world.player;
  if (trigger.type === 'player_dead') return !player.alive;
  if (!player.alive) return false;
  let holds: boolean;
  switch (trigger.type) {
    case 'game_started':
      holds = true;
      break;
    case 'objective_person':
      holds = objective?.kind === 'person' && world.dialogue === null;
      break;
    case 'objective_exit':
      holds = objective?.kind === 'exit';
      break;
    case 'waypoint_near':
      holds = world.zone.waypoint !== null && near(world, trigger.range, world.zone.waypoint);
      break;
    case 'monster_near':
      holds = world.monsters.some((monster: MonsterState): boolean => monster.alive && near(world, trigger.range, monster.pos));
      break;
    case 'item_near':
      holds = world.ground.some((ground: GroundItem): boolean => ground.content.kind === 'item' && ground.find === null && near(world, trigger.range, ground.pos));
      break;
    case 'skill_point':
      holds = player.skillPoints > 0;
      break;
    case 'skill_learned':
      holds = player.learned.includes(trigger.skill) && player.bar.includes(trigger.skill) && (trigger.threat === null || threatened(world, trigger.threat));
      break;
    case 'slot_filled':
      holds = (player.bar[trigger.slot] ?? null) !== null;
      break;
    case 'gear_in_bag':
      holds = gearInBag(world);
      break;
    case 'low_life':
      holds = lifeFraction(world) <= trigger.fraction && canDrink(world, trigger.flask);
      break;
    case 'in_moment':
      holds = insideAwakeMoment(world) && !insideChestMoment(world);
      break;
    case 'strayed_moment':
      holds = strayedFromFight(world);
      break;
    case 'chest_moment':
      holds = insideChestMoment(world);
      break;
    case 'flask_upgrade':
      holds = anyUpgradeReady(world.content, player) && quiet(world, trigger.range);
      break;
  }
  return holds;
}

function usedSlot(world: World, state: HintState, slot: number): boolean {
  const skill: string | null = world.player.bar[slot] ?? null;
  return skill !== null && state.skillsUsed.has(skill);
}

function finished(done: HintDone, world: World, state: HintState, open: ReadonlySet<HintPanel>): boolean {
  const player = world.player;
  let complete: boolean;
  switch (done.type) {
    case 'moved':
      complete = distance(player.pos, state.anchor) >= done.distance;
      break;
    case 'talked':
      complete = state.talked;
      break;
    case 'panel':
      complete = open.has(done.panel);
      break;
    case 'zone_changed':
      complete = state.zoneChanged;
      break;
    case 'skills_used':
      complete = done.slots.every((slot: number): boolean => usedSlot(world, state, slot));
      break;
    case 'picked_up':
      complete = state.pickedUp;
      break;
    case 'equipped':
      complete = wornUids(world).some((uid: number): boolean => !state.equippedUids.has(uid));
      break;
    case 'allocated':
      complete = player.allocated.length > state.allocatedBase || player.skillPoints === 0;
      break;
    case 'drank':
      complete = done.flask === null ? state.drank.size > 0 : state.drank.has(done.flask);
      break;
    case 'alive':
      complete = player.alive;
      break;
    case 'moment_over':
      complete = !insideAwakeMoment(world);
      break;
    case 'moment_won':
      complete = state.won;
      break;
    case 'flask_upgraded':
      complete = state.upgraded;
      break;
  }
  return complete;
}

function observe(state: HintState, world: World, events: readonly WorldEvent[]): void {
  for (const event of events) {
    if (event.type === 'dialogue_line') state.talked = true;
    else if (event.type === 'zone_changed') state.zoneChanged = true;
    else if (event.type === 'pickup' && event.hero === world.player.id) state.pickedUp = true;
    else if (event.type === 'flask_used') state.drank.add(event.resource);
    else if (event.type === 'flask_upgraded') state.upgraded = true;
    else if (event.type === 'moment_ended' && event.outcome === 'resolved') state.won = true;
    else if (event.type === 'skill_start' && event.actorId === world.player.id) state.skillsUsed.add(event.skill.id);
  }
}

function begin(state: HintState, world: World, hint: HintDef): void {
  state.active = hint.id;
  state.anchor = { x: world.player.pos.x, z: world.player.pos.z };
  state.talked = false;
  state.zoneChanged = false;
  state.pickedUp = false;
  state.drank = new Set<FlaskResource>();
  state.upgraded = false;
  state.won = false;
  state.allocatedBase = world.player.allocated.length;
  state.equippedUids = new Set<number>(wornUids(world));
  state.visibleFor = state.shownFor.get(hint.id) ?? 0;
  state.shownFor.delete(hint.id);
  state.lastTime = world.time;
  state.calm = false;
}

export function stillTeaches(defs: HintsDef, state: HintState, trigger: HintTrigger['type'], enabled: boolean): boolean {
  return enabled && defs.hints.some((hint: HintDef): boolean => hint.trigger.type === trigger && !state.seen.has(hint.id));
}

export function stillTeachesSkill(defs: HintsDef, state: HintState, skill: string, slot: number | null, enabled: boolean): boolean {
  const covers = (trigger: HintTrigger): boolean => (trigger.type === 'skill_learned' && trigger.skill === skill) || (trigger.type === 'slot_filled' && trigger.slot === slot);
  return enabled && slot !== null && defs.hints.some((hint: HintDef): boolean => covers(hint.trigger) && !state.seen.has(hint.id));
}

function firstPoint(defs: HintsDef, world: World, state: HintState): HintDef | undefined {
  const player = world.player;
  if (!player.alive || player.level !== 1 || player.skillPoints <= 0 || insideAwakeMoment(world)) return undefined;
  return defs.hints.find((hint: HintDef): boolean => hint.trigger.type === 'skill_point' && !state.seen.has(hint.id) && hint.after.every((id: string): boolean => state.seen.has(id)));
}

function urgentHint(defs: HintsDef, world: World, state: HintState): HintDef | undefined {
  const objective: ObjectiveTarget | null = objectiveTarget(world);
  return defs.hints.find((hint: HintDef): boolean => (hint.trigger.type === 'low_life' || hint.trigger.type === 'player_dead') && !state.seen.has(hint.id) && !state.resting.has(hint.id) && hint.after.every((id: string): boolean => state.seen.has(id)) && triggered(hint.trigger, world, objective));
}

function callBack(defs: HintsDef, state: HintState): HintDef | undefined {
  return defs.hints.find((hint: HintDef): boolean => hint.trigger.type === 'strayed_moment' && !state.seen.has(hint.id) && !state.resting.has(hint.id));
}

function isErrand(hint: HintDef): boolean {
  return ERRANDS.has(hint.done.type);
}

function dueHint(defs: HintsDef, world: World, state: HintState, skipped: ReadonlySet<string> | ReadonlyMap<string, Vec2>, fighting: boolean): HintDef | undefined {
  const objective: ObjectiveTarget | null = objectiveTarget(world);
  return defs.hints.find((hint: HintDef): boolean => !state.seen.has(hint.id) && !state.resting.has(hint.id) && !skipped.has(hint.id) && !(fighting && isErrand(hint)) && hint.after.every((id: string): boolean => state.seen.has(id)) && triggered(hint.trigger, world, objective));
}

function wakeRested(defs: HintsDef, world: World, state: HintState): void {
  for (const hint of defs.hints) {
    if (state.resting.has(hint.id) && !triggered(hint.trigger, world, objectiveTarget(world))) state.resting.delete(hint.id);
  }
}

function creditWalk(defs: HintsDef, world: World, state: HintState): void {
  for (const hint of defs.hints) {
    const from: Vec2 | undefined = state.passedOver.get(hint.id);
    if (from === undefined || hint.done.type !== 'moved' || distance(world.player.pos, from) < hint.done.distance) continue;
    state.passedOver.delete(hint.id);
    state.seen.add(hint.id);
  }
}

function whenIgnored(hint: HintDef, world: World): WhenIgnored {
  return world.player.level === 1 && hint.trigger.type === 'skill_point' ? 'stays' : hint.whenIgnored;
}

export function stepHints(defs: HintsDef, world: World, state: HintState, input: HintInput): HintChange[] {
  const changes: HintChange[] = [];
  observe(state, world, input.events);
  const current: HintDef | undefined = defs.hints.find((hint: HintDef): boolean => hint.id === state.active);
  const flashing: boolean = world.zone.flash !== null;
  const fighting: boolean = input.fighting === true;
  const pending: HintDef | undefined = input.enabled && !flashing ? firstPoint(defs, world, state) : undefined;
  const strayed: boolean = input.enabled && !flashing && strayedFromFight(world);
  const urgent: HintDef | undefined = pending === undefined && !strayed ? undefined : urgentHint(defs, world, state);
  const point: HintDef | undefined = urgent === undefined && !fighting ? pending : undefined;
  const back: HintDef | undefined = strayed && urgent === undefined ? callBack(defs, state) : undefined;
  if (!flashing) {
    wakeRested(defs, world, state);
    creditWalk(defs, world, state);
  }
  if (current !== undefined) {
    if (world.dialogue === null && !flashing && input.onScreen !== false) state.visibleFor += world.time - state.lastTime;
    state.lastTime = world.time;
    if (flashing) return changes;
    const ignored: WhenIgnored | null = state.visibleFor >= HINTS.maxShowSeconds ? whenIgnored(current, world) : null;
    const leave = (done: boolean, achieved: boolean): void => {
      if (done) state.seen.add(current.id);
      state.active = null;
      state.calm = false;
      changes.push({ type: 'hide', hint: current, done, achieved });
    };
    if (finished(current.done, world, state, input.open)) {
      state.passedOver.clear();
      leave(true, true);
    } else if (ignored === 'passes') {
      state.passedOver.clear();
      leave(true, false);
    } else if (ignored === 'returns') {
      state.passedOver.clear();
      state.resting.add(current.id);
      leave(false, false);
    } else if (back !== undefined && current.id !== back.id) {
      leave(false, false);
    } else if (fighting && isErrand(current)) {
      state.shownFor.set(current.id, state.visibleFor);
      leave(false, false);
    } else if (urgent !== undefined && (current.trigger.type === 'skill_point' || current.trigger.type === 'strayed_moment')) {
      leave(false, false);
    } else if (point !== undefined && ['skill_learned', 'item_near', 'gear_in_bag'].includes(current.trigger.type)) {
      leave(false, false);
    } else if (!input.enabled || (!world.player.alive && current.trigger.type !== 'player_dead') || ((current.lapses || ignored === 'stays') && !triggered(current.trigger, world, objectiveTarget(world)))) {
      state.passedOver.clear();
      leave(false, false);
    } else if (ignored === 'stays') {
      state.calm = true;
      const waiting: HintDef | undefined = current.trigger.type === 'skill_point' || current.trigger.type === 'strayed_moment' ? undefined : (point ?? urgent ?? dueHint(defs, world, state, new Set<string>([...state.passedOver.keys(), current.id]), fighting));
      if (waiting !== undefined) {
        state.passedOver.set(current.id, state.anchor);
        leave(false, false);
      }
    }
    return changes;
  }
  if (!input.enabled || flashing) return changes;
  const fresh: HintDef | undefined = urgent ?? back ?? point ?? dueHint(defs, world, state, state.passedOver, fighting);
  if (fresh === undefined) state.passedOver.clear();
  const next: HintDef | undefined = fresh ?? dueHint(defs, world, state, state.passedOver, fighting);
  if (next === undefined) return changes;
  if (next.done.type === 'skills_used' && finished(next.done, world, state, input.open)) {
    state.seen.add(next.id);
    return [{ type: 'hide', hint: next, done: true, achieved: false }];
  }
  begin(state, world, next);
  changes.push({ type: 'show', hint: next });
  return changes;
}
