import { angleBetween, turnToward } from '../../sim/world/movement.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';
import { rollTurn, type RollTurn } from './roll-turn.ts';
import { easeInOut } from './motion-blend.ts';

const TURN = {
  stride: 12,
  pursuit: 10,
  heavy: 7.6,
  acceleration: 76,
  ease: 15,
  floor: 1.5,
  maxMass: 1.4,
  heroCap: 13,
  heroAccel: 128,
  heroEase: 17,
  heroSettle: 0.003,
  strike: 0.22,
  followRate: 22,
  rolling: 2,
  settle: 22,
  aligned: 0.001,
} as const;

export interface StrideTurn {
  attack(windup: number, momentum?: number, roll?: boolean): void;
  settle(): void;
  release(): number;
  advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number;
}

export function strideTurn(scale: number): StrideTurn {
  const mass: number = Math.max(0, Math.min(1, (scale - 1) / (TURN.maxMass - 1)));
  const limit: number = TURN.pursuit + (TURN.heavy - TURN.pursuit) * mass;
  let velocity: number = 0;
  let left: number | null = null;
  let roll: RollTurn | undefined;
  let brace: number | undefined;
  let retreat: number = 0;
  let landingStep: boolean = false;
  let turnSpan: number = 0;
  let turnTime: number = 0;
  let follow: boolean = false;
  let speedIn: number = 0;
  let unwinding: boolean = false;
  const carry = (time: number): number => speedIn * time * (1 - time / turnSpan) ** 2;
  return {
    attack(windup: number, momentum: number = 0, recovering: boolean = false): void {
      unwinding = false;
      brace = undefined;
      landingStep = false;
      left = windup;
      velocity = 0;
      if (recovering) roll ??= rollTurn();
      roll?.start(recovering ? windup : 0);
      turnSpan = Math.min(TURN.strike, windup);
      turnTime = 0;
      speedIn = Math.min(TURN.followRate, momentum);
      follow = momentum > TURN.rolling;
    },
    settle(): void {
      brace = undefined;
      landingStep = false;
      roll?.start(0);
      left = null;
      velocity = turnSpan = turnTime = 0;
      unwinding = true;
    },
    release(): number { return left ?? Infinity; },
    advance(yaw: number, actor: ActorPose, options: SyncOptions, moving: boolean, dt: number): number {
      if (unwinding) {
        const delta: number = angleBetween(yaw, actor.facing);
        if (Math.abs(delta) <= TURN.aligned || actor.knockTime > 0) {
          unwinding = false;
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
      const hero: boolean = options.runningLean !== undefined && options.monsterTurn !== true;
      if (!hero || options.reducePhysiqueMotion === true || actor.busy) brace = undefined;
      else if (actor.recoilBearing !== undefined) {
        if (brace === undefined) velocity = 0;
        brace = actor.recoilBearing;
        retreat = actor.facing;
      } else if (actor.motion !== 'still' || Math.abs(angleBetween(retreat, actor.facing)) > TURN.heroSettle) brace = undefined;
      if (brace !== undefined && actor.held) return yaw;
      const deadline: number = left ?? 0;
      left = deadline > dt ? deadline - dt : null;
      const landing: number | null = roll?.advance(yaw, actor, options, dt) ?? null;
      if (landing !== null) {
        landingStep = hero && (landingStep || (options.look !== null && options.look !== undefined));
        return landing;
      }
      let facing: number = brace ?? actor.facing;
      if (landingStep) {
        const next: ActorPose['nextStep'] = actor.nextStep;
        if (!hero || actor.busy || actor.knockTime > 0 || options.reducePhysiqueMotion === true || next === undefined || (next.x === actor.pos.x && next.z === actor.pos.z)) landingStep = false;
        else {
          facing = Math.atan2(next.x - actor.pos.x, next.z - actor.pos.z);
          if (Math.abs(angleBetween(actor.facing, facing)) < TURN.heroSettle) landingStep = false;
        }
      }
      const delta: number = angleBetween(yaw, facing);
      const winding: boolean = options.runningLean !== undefined && actor.busy;
      const from: number = turnTime;
      turnTime = Math.min(turnSpan, turnTime + dt);
      if (winding && from < turnSpan && !moving && options.seen && (actor.arcLeft === undefined || speedIn > TURN.rolling)) {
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
      if ((winding || (options.monsterTurn === true && options.sharedStride === true && options.seen)) && deadline > 0 && !moving) {
        velocity = 0;
        if (winding && actor.arcLeft !== undefined && !actor.held && dt > 0) return yaw + delta * dt / (actor.arcLeft + dt);
        return turnToward(yaw, actor.facing, Math.max(options.turnRate, Math.abs(delta) / deadline) * dt);
      }
      if ((moving || brace !== undefined || landingStep) && hero) {
        const cap: number = Math.min(options.turnRate, TURN.heroCap);
        const speed: number = Math.min(cap, Math.abs(delta) * TURN.heroEase, Math.sqrt(2 * TURN.heroAccel * Math.abs(delta)));
        const start: number = velocity;
        const difference: number = Math.sign(delta) * speed - start;
        const ramp: number = Math.min(dt, Math.abs(difference) / TURN.heroAccel);
        velocity += Math.sign(difference) * TURN.heroAccel * ramp;
        const step: number = velocity * dt + (start - velocity) * ramp / 2;
        if (dt > 0 && (Math.abs(delta) < TURN.heroSettle || (delta * step > 0 && Math.abs(step) >= Math.abs(delta)))) {
          velocity = 0;
          return facing;
        }
        return yaw + step;
      }
      if (!moving || options.monsterTurn !== true || delta === 0) {
        velocity = 0;
        if (options.runningLean !== undefined && actor.knockTime > 0) return turnToward(yaw, actor.facing, Math.min(options.turnRate, TURN.heroCap) * dt);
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
