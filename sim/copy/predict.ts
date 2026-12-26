import type { Vec2 } from '../math.ts';
import { clamp, distance, lerp } from '../math.ts';
import { heldIn, holdHero } from '../world/bubble.ts';
import { keepOutOfWards } from '../world/wards.ts';
import { holdBehindWalls } from '../world/walls.ts';
import type { Command } from '../world/command-types.ts';
import { startMove, stepWalk } from '../world/hero-walk.ts';
import { glide, glidesWith } from '../world/momentum.ts';
import { tailwindPace } from '../world/tailwind.ts';
import { beingKnocked, MOVEMENT, predictContacts, settleGaits, stepKnock } from '../world/movement.ts';
import type { Intent, Motion, PlayerState, World } from '../world/types.ts';

export const PREDICT = {
  stepMs: 1000 / 30,
  maxLeadMs: 125,
  maxSilentTicks: 5,
  clockBlend: 0.25,
  maxClockRateChange: 0.15,
  oneWayShare: 0.5,
  maxReplayMs: 600,
  rttBlend: 0.25,
  forgetMs: 3000,
  pendingCap: 240,
  settlePerSecond: 10,
  fastSettlePerSecond: 24,
  fullSettleDistance: 0.5,
  maxCorrectionSpeed: 12,
  correctionStep: 0.2,
  sustainedCorrectionSpeed: 6.4,
  strideAllowance: 1.5,
  snapDistance: 3,
  rerouteDistance: 0.5,
} as const;

export interface Footing {
  readonly pos: Vec2;
  readonly facing: number;
  readonly path: readonly Vec2[];
  readonly intent: Intent;
  readonly repathTimer: number;
  readonly moving: boolean;
  readonly motion: Motion;
  readonly gait: number;
  readonly walked: Vec2;
}

interface Outcome {
  readonly from: Vec2;
  readonly intent: Intent;
  readonly path: readonly Vec2[];
  readonly repathTimer: number;
  readonly turnedTo: number | null;
}

interface Pending {
  readonly seq: number | null;
  readonly at: number;
  readonly command: Command;
  readonly outcome: Outcome | null;
}

interface Base {
  readonly footing: Footing;
  readonly knock: Vec2 | null;
  readonly at: number;
  readonly walkAt: number;
  readonly simulationMs: number;
}

function walkStart(before: Base | null, simulationMs: number, at: number, lead: number): number {
  const target: number = at - lead;
  if (before === null || simulationMs <= before.simulationMs) return target;
  const expected: number = before.walkAt + (simulationMs - before.simulationMs);
  const limit: number = Math.max(0, at - before.at) * PREDICT.maxClockRateChange;
  const adjustment: number = clamp((target - expected) * PREDICT.clockBlend, -limit, limit);
  return clamp(expected + adjustment, at - PREDICT.maxLeadMs, at);
}

interface Projection {
  readonly pos: Vec2;
  readonly walking: boolean;
  readonly at: number;
}

function limitStride(previous: Projection, replayed: Vec2, at: number, speed: number): Vec2 {
  const reach: number = Math.max(0, at - previous.at) * speed * PREDICT.strideAllowance / 1000;
  const stride: number = distance(previous.pos, replayed);
  if (stride <= reach) return replayed;
  const fraction: number = reach / stride;
  return { x: lerp(previous.pos.x, replayed.x, fraction), z: lerp(previous.pos.z, replayed.z, fraction) };
}

function remaining(offset: Vec2, seconds: number): number {
  const metres: number = Math.hypot(offset.x, offset.z);
  if (metres === 0) return 0;
  const rate: number = lerp(PREDICT.settlePerSecond, PREDICT.fastSettlePerSecond, Math.min(1, metres / PREDICT.fullSettleDistance));
  const budget: number = Math.max(PREDICT.correctionStep, PREDICT.sustainedCorrectionSpeed * seconds);
  const travel: number = Math.min(PREDICT.maxCorrectionSpeed * seconds, budget);
  return Math.max(Math.exp(-rate * seconds), 1 - travel / metres);
}

export interface Predictor {
  active(): boolean;
  lead(): number;
  latency(): number | null;
  pending(): number;
  offset(): Vec2;
  sent(world: World, seq: number, command: Command, at: number): void;
  foresee(world: World, command: Command, at: number): void;
  forgo(): void;
  restore(hero: PlayerState): void;
  heard(world: World, ack: number | null, at: number): void;
  show(world: World, at: number): void;
  reset(): void;
}

export function footingOf(hero: PlayerState): Footing {
  return {
    pos: { x: hero.pos.x, z: hero.pos.z },
    facing: hero.facing,
    path: hero.path.map((point: Vec2): Vec2 => ({ x: point.x, z: point.z })),
    intent: hero.intent,
    repathTimer: hero.repathTimer,
    moving: hero.moving,
    motion: hero.motion,
    gait: hero.gait,
    walked: { x: hero.walked.x, z: hero.walked.z },
  };
}

export function putFooting(hero: PlayerState, footing: Footing): void {
  hero.pos = { x: footing.pos.x, z: footing.pos.z };
  hero.facing = footing.facing;
  hero.path = footing.path.map((point: Vec2): Vec2 => ({ x: point.x, z: point.z }));
  hero.intent = footing.intent;
  hero.repathTimer = footing.repathTimer;
  hero.moving = footing.moving;
  hero.motion = footing.motion;
  hero.gait = footing.gait;
  hero.walked = { x: footing.walked.x, z: footing.walked.z };
}

function steer(world: World, hero: PlayerState, command: Command): Outcome | null {
  const from: Vec2 = { x: hero.pos.x, z: hero.pos.z };
  const { facing } = hero;
  if (command.type === 'move' || command.type === 'walk') startMove(world, hero, command.dest, command.held, command.type === 'walk');
  else if (command.type === 'stop') {
    hero.intent = { type: 'idle' };
    hero.path = [];
  } else return null;
  return { from, intent: hero.intent, path: hero.path.map((point: Vec2): Vec2 => ({ x: point.x, z: point.z })), repathTimer: hero.repathTimer, turnedTo: hero.facing === facing ? null : hero.facing };
}

function blocksWalk(step: Pending): boolean {
  return step.outcome === null && step.command.type !== 'hold' && step.command.type !== 'steer' && step.command.type !== 'skill';
}

function predictChannel(world: World, hero: PlayerState, steps: readonly Pending[], start: number, at: number): void {
  const action = hero.action;
  if (action === null || action.phase === 'recovery' || action.skill.press?.type !== 'channel' || !glidesWith(action.skill.press)) return;
  if (!hero.alive || beingKnocked(hero) || hero.root > 0 || hero.pivot !== null) return;
  const projected: PlayerState = { ...hero, action: { ...action } };
  let time: number = Math.max(start, at - PREDICT.maxReplayMs);
  const advanceTo = (until: number): void => {
    while (until - time > 1e-6) {
      const ms: number = Math.min(PREDICT.stepMs, until - time);
      projected.moving = glide(world.grid, projected, ms / 1000, world.content.player.turnRate, tailwindPace(world, hero));
      time += ms;
    }
  };
  for (const step of steps) {
    const command: Command = step.command;
    advanceTo(step.at);
    if (command.type === 'hold' && command.slot === action.slot && !command.down) {
      projected.moving = false;
      time = at;
      break;
    }
    if (command.type === 'steer' && projected.action !== null) projected.action.goal = command.aim;
  }
  advanceTo(at);
  hero.facing = projected.facing;
  hero.moving = projected.moving;
}

function follows(hero: PlayerState): boolean {
  return hero.alive && hero.action === null && hero.pivot === null && !beingKnocked(hero) && hero.root <= 0 && hero.tempo > 0 && (hero.intent.type === 'idle' || hero.intent.type === 'move');
}

function pushed(world: World, velocity: Vec2, elapsed: number): Vec2 {
  if (elapsed <= 0) return { ...world.player.pos };
  const hero: PlayerState = { ...world.player, pos: { ...world.player.pos }, walked: { x: 0, z: 0 }, knock: { ...velocity } };
  const scene: World = { ...world, player: hero, heroes: [hero], monsters: [] };
  const start: Vec2 = world.player.pos;
  stepKnock(world.grid, hero, Math.min(elapsed, PREDICT.stepMs) / 1000);
  hero.knock.x = 0;
  hero.knock.z = 0;
  keepOutOfWards(scene);
  holdBehindWalls(scene, new Map([[hero, start]]));
  holdHero(scene, start, heldIn(scene, start));
  return hero.pos;
}

function advance(world: World, hero: PlayerState, ms: number): void {
  let left: number = ms;
  while (left > 1e-6) {
    const dt: number = Math.min(PREDICT.stepMs, left) / 1000;
    const from: Vec2 = { ...hero.pos };
    hero.moving = false;
    hero.motion = 'still';
    hero.repathTimer -= dt;
    if (hero.intent.type === 'move' && hero.path.length === 0) hero.intent = { type: 'idle' };
    hero.walked = stepWalk(world, hero, dt) ? { x: hero.pos.x - from.x, z: hero.pos.z - from.z } : { x: 0, z: 0 };
    predictContacts(world, hero, dt);
    if (world.wards.length > 0 || world.areas.length > 0) {
      const body: PlayerState = { ...hero, knock: { x: 0, z: 0 } };
      const scene: World = { ...world, player: body, heroes: [body], monsters: [] };
      keepOutOfWards(scene);
      holdBehindWalls(scene, new Map([[body, from]]));
    }
    holdHero(world, from, heldIn(world, from));
    settleGaits(new Map([[hero, from]]), dt);
    left -= dt * 1000;
  }
}

function settled(outcome: Outcome, hero: PlayerState): void {
  hero.intent = outcome.intent;
  hero.path = outcome.path.map((point: Vec2): Vec2 => ({ x: point.x, z: point.z }));
  hero.repathTimer = outcome.repathTimer;
  if (outcome.turnedTo !== null) hero.facing = outcome.turnedTo;
}

export function createPredictor(onSnap?: (metres: number) => void): Predictor {
  let base: Base | null = null;
  let pending: Pending[] = [];
  let rtt: number | null = null;
  let live: boolean = false;
  let offset: Vec2 = { x: 0, z: 0 };
  let shownAt: number | null = null;
  let projected: Projection | null = null;

  const leadMs = (): number => Math.min((rtt ?? 0) * PREDICT.oneWayShare, PREDICT.maxLeadMs);

  const replay = (world: World, from: Base, steps: readonly Pending[], at: number, lead: number = leadMs()): Vec2 => {
    const hero: PlayerState = world.player;
    putFooting(hero, from.footing);
    if (from.knock !== null) return pushed(world, from.knock, at - from.at);
    if (hero.action !== null) predictChannel(world, hero, steps, from.at - lead, at);
    if (!follows(hero) || steps.some(blocksWalk)) return { x: hero.pos.x, z: hero.pos.z };
    const until: number = lead > 0 ? Math.min(at, from.at + PREDICT.maxSilentTicks * PREDICT.stepMs) : at;
    const first: number = lead > 0 ? from.walkAt : clamp(steps.find((step: Pending): boolean => step.outcome !== null)?.at ?? from.at, from.at - PREDICT.maxLeadMs, from.at);
    let time: number = Math.max(until - PREDICT.maxReplayMs, first);
    for (const step of steps) {
      if (step.at > until) break;
      if (step.outcome === null) continue;
      advance(world, hero, Math.max(0, step.at - time));
      time = Math.max(time, step.at);
      const outcome: Outcome = distance(hero.pos, step.outcome.from) > PREDICT.rerouteDistance ? (steer(world, hero, step.command) ?? step.outcome) : step.outcome;
      settled(outcome, hero);
    }
    advance(world, hero, Math.max(0, until - time));
    return { x: hero.pos.x, z: hero.pos.z };
  };

  const forget = (at: number): void => {
    const kept: Pending[] = pending.filter((step: Pending): boolean => (blocksWalk(step)) || at - step.at <= PREDICT.forgetMs);
    let over: number = kept.length - PREDICT.pendingCap;
    pending = kept.filter((step: Pending): boolean => {
      if (over <= 0 || blocksWalk(step)) return true;
      over -= 1;
      return false;
    });
  };

  return {
    active: (): boolean => live,
    lead: leadMs,
    latency: (): number | null => rtt,
    pending: (): number => pending.length,
    offset: (): Vec2 => offset,
    sent(world: World, seq: number, command: Command, at: number): void {
      if (!live) return;
      const outcome: Outcome | null = steer(world, world.player, command);
      if (outcome !== null) pending = pending.map((step: Pending): Pending => (step.seq === null ? { ...step, seq } : step));
      pending.push({ seq, at, command, outcome });
      forget(at);
    },
    foresee(world: World, command: Command, at: number): void {
      if (!live) return;
      const outcome: Outcome | null = steer(world, world.player, command);
      if (outcome === null) return;
      pending.push({ seq: null, at, command, outcome });
      forget(at);
    },
    forgo(): void {
      pending = pending.filter((step: Pending): boolean => step.seq !== null);
    },
    restore(hero: PlayerState): void {
      if (live && base !== null) putFooting(hero, base.footing);
    },
    heard(world: World, ack: number | null, at: number): void {
      if (ack === null) {
        live = false;
        base = null;
        projected = null;
        rtt = null;
        shownAt = null;
        pending = [];
        offset = { x: 0, z: 0 };
        return;
      }
      const previousLead: number = leadMs();
      const before: Base | null = base;
      const steps: Pending[] = pending;
      const answered: Pending | undefined = steps.findLast((step: Pending): boolean => step.seq !== null && step.seq <= ack);
      if (answered !== undefined) rtt = rtt === null ? at - answered.at : rtt + (at - answered.at - rtt) * PREDICT.rttBlend;
      const simulationMs: number = world.time * 1000;
      const walkAt: number = walkStart(previousLead > 0 ? before : null, simulationMs, at, leadMs());
      const velocity: Vec2 = world.player.knock;
      const knock: Vec2 | null = Math.hypot(velocity.x, velocity.z) >= MOVEMENT.knockRest ? { ...velocity } : null;
      const fresh: Base = { footing: footingOf(world.player), knock, at, walkAt, simulationMs };
      pending = steps.filter((step: Pending): boolean => step.seq === null || step.seq > ack);
      forget(at);
      if (live && before !== null) {
        const walking: boolean = knock === null && follows(world.player);
        let was: Vec2;
        if (projected !== null && (projected.walking !== walking || projected.at === at)) was = projected.pos;
        else {
          const prior: Vec2 = replay(world, before, steps, at, previousLead);
          was = walking && projected !== null ? limitStride(projected, prior, at, world.player.stats.moveSpeed) : prior;
        }
        const now: Vec2 = replay(world, fresh, pending, at);
        projected = { pos: now, walking, at };
        offset = { x: offset.x + was.x - now.x, z: offset.z + was.z - now.z };
        const correction: number = Math.hypot(offset.x, offset.z);
        if (correction > PREDICT.snapDistance) {
          onSnap?.(correction);
          offset = { x: 0, z: 0 };
        }
      }
      putFooting(world.player, fresh.footing);
      base = fresh;
      live = true;
    },
    show(world: World, at: number): void {
      if (!live || base === null) return;
      const since: number = shownAt === null ? 0 : Math.max(0, at - shownAt);
      shownAt = at;
      const keep: number = remaining(offset, since / 1000);
      offset = { x: offset.x * keep, z: offset.z * keep };
      const shown: Vec2 = replay(world, base, pending, at);
      projected = { pos: shown, walking: base.knock === null && follows(world.player), at };
      world.player.pos = { x: shown.x + offset.x, z: shown.z + offset.z };
    },
    reset(): void {
      live = false;
      projected = null;
      rtt = null;
      base = null;
      pending = [];
      offset = { x: 0, z: 0 };
      shownAt = null;
    },
  };
}
