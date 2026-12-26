import { angleBetween, turnToward } from '../../sim/world/movement.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';

const TURN = {
  stride: 12,
  pursuit: 10,
  heavy: 7.6,
  acceleration: 76,
  ease: 15,
  floor: 1.5,
  maxMass: 1.4,
} as const;

export interface StrideTurn {
  attack(windup: number): void;
  release(): number;
  advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number;
}

export function strideTurn(scale: number): StrideTurn {
  const mass: number = Math.max(0, Math.min(1, (scale - 1) / (TURN.maxMass - 1)));
  const limit: number = TURN.pursuit + (TURN.heavy - TURN.pursuit) * mass;
  let velocity: number = 0;
  let left: number | null = null;
  return {
    attack(windup: number): void {
      left = windup;
    },
    release(): number { return left ?? Infinity; },
    advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number {
      const delta: number = angleBetween(yaw, actor.facing);
      const deadline: number = left ?? 0;
      left = deadline > dt ? deadline - dt : null;
      const winding: boolean = options.runningLean !== undefined && actor.busy;
      if ((winding || (options.monsterTurn === true && options.sharedStride === true)) && options.seen && deadline > 0 && !moving) {
        velocity = 0;
        return turnToward(yaw, actor.facing, Math.max(options.turnRate, Math.abs(delta) / deadline) * dt);
      }
      if (!moving || options.monsterTurn !== true || delta === 0) {
        velocity = 0;
        return turnToward(yaw, actor.facing, (moving ? Math.min(options.turnRate, TURN.stride) : options.turnRate) * dt);
      }
      const cap: number = Math.min(options.turnRate, limit, Math.max(TURN.floor, TURN.ease * Math.abs(delta)));
      const start: number = Math.max(0, Math.sign(delta) * velocity);
      const speed: number = Math.min(cap, start + TURN.acceleration * dt);
      const ramp: number = Math.max(0, speed - start) / TURN.acceleration;
      const step: number = speed * dt - (speed - start) * ramp / 2;
      velocity = step >= Math.abs(delta) ? 0 : Math.sign(delta) * speed;
      return turnToward(yaw, actor.facing, step);
    },
  };
}
