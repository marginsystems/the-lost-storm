import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { isWalkable, lineWalkable, paceAt } from '../nav/grid.ts';
import { directPath, nearFace } from '../nav/path.ts';
import { walkPath } from './chase.ts';
import type { Steering, SteerStep } from './movement.ts';
import { beingKnocked, faceToward, steerAlong } from './movement.ts';
import { pastBlocks, roundPast, stillRound } from './stick.ts';
import { tailwindPace } from './tailwind.ts';
import type { PlayerState, World } from './types.ts';

export const HERO_WALK = {
  moveDeadZone: 0.7,
  faceDeadZone: 0.1,
  faceTurn: 0.35,
  resumeDistance: 1.4,
  repathInterval: 0.2,
  firstStride: 0.47,
  launchTime: 0.15,
  brakeTime: 0.18,
  plantSpeed: 0.18,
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

function heroSteering(world: World): Steering {
  return { ...STEERING, maxTurnRate: world.content.player.walkTurnRate };
}

export function setDestination(world: World, player: PlayerState, dest: Vec2): void {
  player.path = walkPath(world, player.pos, dest);
  player.repathTimer = HERO_WALK.repathInterval;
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
  if (openings.length === 0) return null;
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
  return { path: walkPath(world, player.pos, aim), pressing };
}

export function startMove(world: World, player: PlayerState, dest: Vec2, held: boolean, around: boolean): void {
  const way: HeldWay = held || around ? heldWay(world, player, dest, around) : { path: walkPath(world, player.pos, dest), pressing: false };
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
  if (cruise <= 0) return 0;
  const gain: number = (1 - HERO_WALK.firstStride) * dt / HERO_WALK.launchTime;
  const drive: number = Math.min(1, Math.max(HERO_WALK.firstStride, player.gait / cruise) + gain);
  if (player.path.length > 1) return drive;
  const brake: number = Math.sqrt(2 * distance(player.pos, goal) / (cruise * HERO_WALK.brakeTime));
  return Math.min(drive, Math.max(HERO_WALK.plantSpeed, brake));
}

export function stepWalk(world: World, player: PlayerState, dt: number): boolean {
  if (beingKnocked(player) || player.root > 0 || player.tempo <= 0 || player.path.length === 0) return false;
  const speed: number = player.stats.moveSpeed * tailwindPace(world, player) * player.tempo;
  const step: SteerStep = steerAlong(world.grid, player, player.path, speed * dt, dt, heroSteering(world), (): number => driveLimit(world, player, speed, dt));
  const stuck: boolean = step.tried > HERO_WALK.stuckStep && step.moved <= HERO_WALK.stuckStep;
  player.moving = !stuck && (player.path.length > 0 || step.moved > HERO_WALK.stuckStep);
  if (stuck) {
    player.path = [];
    player.repathTimer = HERO_WALK.repathInterval;
  } else if (player.path.length === 0) player.repathTimer = 0;
  return player.moving;
}
