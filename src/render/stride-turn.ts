import { angleBetween, turnToward } from '../../sim/world/movement.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';
import { easeInOut } from './motion-blend.ts';

const TURN = {
  stride: 12,
  pursuit: 10,
  heavy: 7.6,
  acceleration: 76,
  ease: 15,
  floor: 1.5,
  maxMass: 1.4,
  strike: 0.22,
  followRate: 22,
  rolling: 2,
  settle: 22,
  aligned: 0.001,
} as const;

export interface StrideTurn {
  attack(windup: number, momentum?: number): void;
  settle(): void;
  release(): number;
  advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number;
}

export function strideTurn(scale: number): StrideTurn {
  const mass: number = Math.max(0, Math.min(1, (scale - 1) / (TURN.maxMass - 1)));
  const limit: number = TURN.pursuit + (TURN.heavy - TURN.pursuit) * mass;
  let velocity: number = 0;
  let left: number | null = null;
  let turnSpan: number = 0;
  let turnTime: number = 0;
  let follow: boolean = false;
  let speedIn: number = 0;
  let landing: boolean = false;
  const carry = (time: number): number => speedIn * time * (1 - time / turnSpan) ** 2;
  return {
    attack(windup: number, momentum: number = 0): void {
      landing = false;
      left = windup;
      turnSpan = Math.min(TURN.strike, windup);
      turnTime = 0;
      speedIn = Math.min(TURN.followRate, momentum);
      follow = momentum > TURN.rolling;
    },
    settle(): void {
      left = null;
      velocity = turnSpan = turnTime = 0;
      landing = true;
    },
    release(): number { return left ?? Infinity; },
    advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number {
      const delta: number = angleBetween(yaw, actor.facing);
      if (landing) {
        if (Math.abs(delta) <= TURN.aligned || actor.knockTime > 0) {
          landing = false;
          velocity = 0;
        } else {
          const rate: number = Math.min(TURN.settle, options.turnRate, 2 * TURN.stride / Math.abs(delta));
          const span: number = rate * dt;
          const decay: number = Math.exp(-span);
          const start: number = Math.sign(delta) * Math.min(Math.abs(delta) * rate, Math.max(0, velocity * Math.sign(delta)));
          const slope: number = start - rate * delta;
          velocity = Math.max(-TURN.stride, Math.min(TURN.stride, (start - slope * span) * decay));
          const step: number = delta * (1 - decay) + slope * dt * decay;
          return turnToward(yaw, actor.facing, Math.min(TURN.stride * dt, Math.abs(step)));
        }
      }
      const deadline: number = left ?? 0;
      left = deadline > dt ? deadline - dt : null;
      const winding: boolean = options.runningLean !== undefined && actor.busy;
      const from: number = turnTime;
      turnTime = Math.min(turnSpan, turnTime + dt);
      if (winding && from < turnSpan && !moving && options.seen) {
        velocity = 0;
        const base: number = yaw - carry(from);
        const gap: number = angleBetween(base, actor.facing);
        const ahead: number = gap + Math.PI * 2;
        if (gap >= 0 || (from === 0 && ahead > turnSpan * TURN.followRate)) follow = false;
        const late: boolean = !follow && speedIn > TURN.rolling && gap < 0;
        const start: number = easeInOut((from / turnSpan) ** (late ? 2 : 1));
        const step: number = (easeInOut((turnTime / turnSpan) ** (late ? 2 : 1)) - start) / Math.max(Number.EPSILON, 1 - start);
        return turnTime >= turnSpan ? actor.facing : base + (follow ? ahead : gap) * step + carry(turnTime);
      }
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
