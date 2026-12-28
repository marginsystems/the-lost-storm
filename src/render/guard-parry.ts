import { type Object3D, Quaternion, Vector3 } from 'three';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

const PARRY = {
  ready: 0.083,
  rise: 0.075,
  whip: 0.042,
  return: 0.205,
  base: 0.36,
  reach: 0.49,
  force: 0.68,
  arm: -0.44,
  fold: 0.62,
  wrist: 0.24,
  drop: 0.32,
  roll: 0.52,
} as const;

const UP = new Vector3(0, 1, 0);

export interface GuardParry {
  strike(force: Vector3, amount: number): void;
  apply(left: number | undefined): void;
  restore(): void;
  reset(): void;
}

export function guardParry(model: Object3D): GuardParry | null {
  const arm = model.getObjectByName('upperarm_r');
  const elbow = arm?.getObjectByName('lowerarm_r');
  const hand = elbow?.getObjectByName('hand_r');
  if (!arm || !elbow || !hand) return null;
  const shoulder = new Quaternion();
  const forearm = new Quaternion();
  const wrist = new Quaternion();
  const reach = new Vector3();
  const side = new Vector3();
  const axis = new Vector3();
  const pivot = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let windup: number = 0;
  let start: number = 0;
  let strength: number = 0;
  let applied: boolean = false;

  const restore = (): void => {
    if (!applied) return;
    arm.quaternion.copy(shoulder);
    elbow.quaternion.copy(forearm);
    hand.quaternion.copy(wrist);
    applied = false;
  };

  return {
    restore,
    strike(force: Vector3, amount: number): void {
      if (windup <= PARRY.ready) return;
      hand.getWorldPosition(reach).sub(elbow.getWorldPosition(pivot)).normalize();
      side.set(-force.z, 0, force.x).normalize();
      axis.copy(force);
      strength = Math.min(1, amount / PARRY.force) * easeInOut((-reach.dot(force) - PARRY.base) / PARRY.reach);
      start = windup;
    },
    apply(left: number | undefined): void {
      windup = left ?? 0;
      const elapsed = start - windup;
      if (windup <= PARRY.ready || elapsed < 0 || elapsed >= PARRY.return) {
        strength = 0;
        return;
      }
      if (applied || strength <= 0) return;
      const open = easeInOut(elapsed < PARRY.rise ? elapsed / PARRY.rise : (PARRY.return - elapsed) / (PARRY.return - PARRY.rise));
      const quick = easeInOut(elapsed < PARRY.whip ? elapsed / PARRY.whip : (PARRY.return - elapsed) / (PARRY.return - PARRY.whip));
      const pressure = strength * easeInOut((windup - PARRY.ready) / PARRY.rise);
      const weight = pressure * open;
      shoulder.copy(arm.quaternion);
      forearm.copy(elbow.quaternion);
      wrist.copy(hand.quaternion);
      applied = true;
      turnInWorld(hand, axis, PARRY.roll * pressure * quick, spare);
      turnInWorld(elbow, side, PARRY.drop * weight, spare);
      turnInWorld(arm, UP, PARRY.arm * weight, spare);
      turnInWorld(elbow, UP, PARRY.fold * weight, spare);
      turnInWorld(hand, UP, PARRY.wrist * weight, spare);
    },
    reset(): void {
      restore();
      windup = start = strength = 0;
    },
  };
}
