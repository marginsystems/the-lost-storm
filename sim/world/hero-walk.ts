import { distance, facingOf } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { moveWithCollision, isWalkable, lineWalkable, paceAt } from '../nav/grid.ts';
import { directPath, nearFace } from '../nav/path.ts';
import { walkPath } from './chase.ts';
import type { Steering, SteerStep } from './movement.ts';
import { angleBetween, beingKnocked, faceToward, steerAlong, turnToward } from './movement.ts';
import { pastBlocks, roundPast, stillRound } from './stick.ts';
import { tailwindPace } from './tailwind.ts';
import type { PlayerState, World } from './types.ts';

export const HERO_WALK = {
  moveDeadZone: 0.7,
  faceDeadZone: 0.1,
  faceTurn: 0.35,
  resumeDistance: 1.4,
  repathInterval: 0.2,
  farSearch: 24000,
  farInterval: 1,
  cruise: 0.78,
  launchTime: 0.36,
  approach: 1.2,
  walkPace: 0.4,
  brakeTime: 0.34,
  pivotTime: 0.14,
  pivotAngle: 1.15,
  pivotRate: 11,
  bankRate: 5,
  stuckStep: 1e-4,
} as const;

const STEERING: Steering = {
  maxTurnRate: 24,
  minTurnRate: 2,
  turnGain: 24,
  fullSpeedAngle: 0.35,
  sharpAngle: 0.9,
  sharpSpeed: 0,
  passRadius: 0.45,
  settleRadius: 0.3,
};

function heroSteering(world: World, directed: boolean): Steering {
  return { ...STEERING, maxTurnRate: directed ? Math.min(world.content.player.walkTurnRate, HERO_WALK.pivotRate) : world.content.player.walkTurnRate };
}

function wayTo(world: World, player: PlayerState, dest: Vec2): Vec2[] {
  const near: Vec2[] = walkPath(world, player.pos, dest);
  return near.length > 0 ? near : walkPath(world, player.pos, dest, HERO_WALK.farSearch);
}

export function setDestination(world: World, player: PlayerState, dest: Vec2): void {
  player.path = wayTo(world, player, dest);
  player.repathTimer = HERO_WALK.repathInterval;
}

export function keepDestination(world: World, player: PlayerState, dest: Vec2): void {
  const near: Vec2[] = walkPath(world, player.pos, dest);
  player.repathTimer = HERO_WALK.repathInterval;
  if (near.length > 0) player.path = near;
  else if (player.path.length === 0) {
    player.path = walkPath(world, player.pos, dest, HERO_WALK.farSearch);
    player.repathTimer = HERO_WALK.farInterval;
  }
}

function onTheWayTo(player: PlayerState, aim: Vec2): boolean {
  const end: Vec2 | undefined = player.path.at(-1);
  return player.intent.type === 'move' && end !== undefined && distance(end, aim) < HERO_WALK.resumeDistance;
}

function heldAim(world: World, player: PlayerState, dest: Vec2): Vec2 {
  const walkable: boolean = isWalkable(world.grid, dest.x, dest.z);
  return walkable ? dest : (nearFace(world.grid, player.pos, dest) ?? dest);
}

interface HeldWay {
  readonly path: Vec2[] | null;
  readonly pressing: boolean;
}

function roundWay(world: World, player: PlayerState, dest: Vec2): Vec2[] | null {
  if (lineWalkable(world.grid, player.pos, dest)) return null;
  const openings: Vec2[] = pastBlocks(world.grid, player.pos, dest);
  if (openings.length === 0) return player.intent.type === 'move' && player.path.length > 0 && distance(player.intent.dest, dest) < HERO_WALK.resumeDistance ? player.path : null;
  const going: boolean = player.intent.type === 'move' && player.path.length > 0;
  if (going && (stillRound(player.path, openings) || player.repathTimer > 0)) return player.path;
  if (player.repathTimer > 0) return null;
  player.repathTimer = HERO_WALK.repathInterval;
  return roundPast(world.grid, player.pos, openings);
}

function heldWay(world: World, player: PlayerState, dest: Vec2, around: boolean): HeldWay {
  const round: Vec2[] | null = around ? roundWay(world, player, dest) : null;
  if (round !== null) return { path: round, pressing: false };
  const pressing: boolean = !isWalkable(world.grid, dest.x, dest.z);
  const aim: Vec2 = heldAim(world, player, dest);
  const direct: Vec2[] | null = directPath(world.grid, player.pos, aim);
  if (direct !== null) return { path: direct, pressing };
  if (player.repathTimer > 0) return { path: player.path.length > 0 ? player.path : null, pressing };
  player.repathTimer = HERO_WALK.repathInterval;
  const near: Vec2[] = walkPath(world, player.pos, aim);
  if (near.length > 0) return { path: near, pressing };
  if (onTheWayTo(player, aim)) return { path: player.path, pressing };
  if (around) return { path: near, pressing };
  player.repathTimer = HERO_WALK.farInterval;
  return { path: walkPath(world, player.pos, aim, HERO_WALK.farSearch), pressing };
}

export function startMove(world: World, player: PlayerState, dest: Vec2, held: boolean, around: boolean): void {
  const way: HeldWay = held || around ? heldWay(world, player, dest, around) : { path: wayTo(world, player, dest), pressing: false };
  const path: Vec2[] | null = way.path;
  if (path === null) return;
  const goal: Vec2 = path.at(-1) ?? player.pos;
  const reach: number = distance(player.pos, goal);
  const standing: boolean = player.path.length === 0;
  const pressing: boolean = way.pressing;
  const deadZone: number = pressing ? HERO_WALK.faceDeadZone : HERO_WALK.moveDeadZone;
  const tooClose: boolean = reach < deadZone || (held && !pressing && standing && reach < HERO_WALK.resumeDistance);
  if (tooClose) {
    const prior: Vec2 | undefined = player.path[0];
    if (held && !pressing && player.intent.type === 'move' && player.path.length === 1 && prior !== undefined && distance(prior, goal) <= HERO_WALK.faceDeadZone) return;
    if (pressing) faceToward(player, { x: dest.x - player.pos.x, z: dest.z - player.pos.z }, HERO_WALK.faceTurn);
    if (!held || reach < deadZone) {
      player.intent = { type: 'idle' };
      player.path = [];
    }
    return;
  }
  player.intent = { type: 'move', dest };
  player.path = path;
  if (!held && !around) player.repathTimer = HERO_WALK.repathInterval;
}

function driveLimit(world: World, player: PlayerState, speed: number, dt: number): number {
  const goal: Vec2 | undefined = player.path[0];
  if (player.intent.type !== 'move' || goal === undefined) return 1;
  const cruise: number = speed * paceAt(world.grid, player.pos.x, player.pos.z);
  if (cruise <= 0 || dt <= 0) return 0;
  const gain: number = dt / HERO_WALK.launchTime;
  const first: number = Math.max(gain / 2, 2 * HERO_WALK.stuckStep / (cruise * dt));
  const drive: number = Math.min(1, player.gait > 0 ? player.gait / cruise + gain : first);
  if (player.path.length > 1) return drive;
  const remaining: number = distance(player.pos, goal);
  const approach: number = remaining < HERO_WALK.approach ? Math.max(player.gait / cruise, HERO_WALK.walkPace) : 1;
  const halfStep: number = dt / (2 * HERO_WALK.brakeTime);
  const brake: number = Math.sqrt(2 * remaining / (cruise * HERO_WALK.brakeTime) + halfStep * halfStep) - halfStep;
  return Math.min(drive, approach, Math.max(first, dt / HERO_WALK.brakeTime, brake));
}

function brakeForTurn(world: World, player: PlayerState, speed: number, dt: number): boolean {
  const goal: Vec2 | undefined = player.path[0];
  if (goal === undefined || player.path.length !== 1 || player.gait <= 0) return false;
  const heading: number = facingOf({ x: goal.x - player.pos.x, z: goal.z - player.pos.z });
  if (Math.abs(angleBetween(player.facing, heading)) < HERO_WALK.pivotAngle) return false;
  const cruise: number = speed * paceAt(world.grid, player.pos.x, player.pos.z);
  const carry: number = (Math.min(cruise, player.gait) - cruise * dt / HERO_WALK.pivotTime) * dt;
  if (carry <= HERO_WALK.stuckStep) return false;
  const from: Vec2 = { ...player.pos };
  const turn: number = turnToward(player.facing, heading, Math.min(world.content.player.walkTurnRate, HERO_WALK.bankRate) * dt);
  moveWithCollision(world.grid, player.pos, Math.sin(turn) * carry, Math.cos(turn) * carry);
  if (distance(from, player.pos) <= HERO_WALK.stuckStep) return false;
  player.facing = turn;
  player.motion = 'stride';
  player.moving = true;
  return true;
}

export function stepWalk(world: World, player: PlayerState, dt: number): boolean {
  if (beingKnocked(player) || player.root > 0 || player.tempo <= 0 || player.path.length === 0) return false;
  const directed: boolean = player.intent.type === 'move' && player.scriptedPace !== true;
  const speed: number = player.stats.moveSpeed * tailwindPace(world, player) * player.tempo * (directed ? HERO_WALK.cruise : 1);
  if (directed && brakeForTurn(world, player, speed, dt)) return true;
  const step: SteerStep = steerAlong(world.grid, player, player.path, speed * dt, dt, heroSteering(world, directed), (): number => directed ? driveLimit(world, player, speed, dt) : 1);
  const stuck: boolean = step.tried > HERO_WALK.stuckStep && step.moved <= HERO_WALK.stuckStep;
  player.moving = !stuck && (player.path.length > 0 || step.moved > HERO_WALK.stuckStep);
  if (stuck) {
    player.path = [];
    player.repathTimer = HERO_WALK.repathInterval;
  } else if (player.path.length === 0) player.repathTimer = 0;
  return player.moving;
}
