import { type Object3D, Quaternion, Vector3 } from 'three';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import { guardParry } from './guard-parry.ts';

const TRANSFER = {
  damping: 10,
  frequency: 27,
  lag: 4.3,
  maximum: 0.096,
  twist: 0.57,
  roll: 0.195,
  rise: 0.102,
  settle: 0.273,
  limit: 0.17,
  grounded: 0.075,
  sole: 0.016,
  clearance: 0.13,
  release: 0.045,
  stance: 0.22,
  rest: 0.0005,
} as const;

interface Boot {
  readonly ankle: Object3D;
  readonly toe: Object3D;
  readonly leg: StrideLeg;
  readonly at: Vector3;
  readonly base: Quaternion;
}

function boot(model: Object3D, side: string): Boot | null {
  const thigh = model.getObjectByName('thigh_' + side);
  const knee = thigh?.getObjectByName('calf_' + side);
  const ankle = knee?.getObjectByName('foot_' + side);
  const toe = ankle?.getObjectByName('ball_' + side);
  if (thigh === undefined || knee === undefined || ankle === undefined || toe?.parent !== ankle) return null;
  return { ankle, toe, leg: strideLeg(thigh, knee, ankle), at: new Vector3(), base: new Quaternion() };
}

export interface GuardWeight {
  strike(x: number, z: number, strength: number, side: number): void;
  step(dt: number): void;
  apply(floor: number, sweepLeft?: number): void;
  restore(): void;
  reset(): void;
}

export function guardWeight(model: Object3D, scale: number): GuardWeight | null {
  const mantle = model.getObjectByName('EnemyMantle');
  if (mantle === undefined) return null;
  const left = boot(model, 'l');
  const right = boot(model, 'r');
  const parry = guardParry(model);
  const base = new Quaternion();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const force = new Vector3();
  const tilt = new Vector3();
  const velocity = new Vector3();
  const axis = new Vector3();
  const offset = new Vector3();
  const lever = new Vector3();
  let rolled: Boot | null = null;
  let unloaded: Boot | null = null;
  let elapsed: number = TRANSFER.settle;
  let strength: number = 0;
  let applied: boolean = false;

  const restore = (): void => {
    parry?.restore();
    if (applied) mantle.quaternion.copy(base);
    applied = false;
    if (rolled !== null) rolled.toe.quaternion.copy(rolled.base);
    left?.leg.restore();
    right?.leg.restore();
    rolled = null;
  };

  const clear = (foot: Boot | null, floor: number): void => {
    if (foot === null || foot === rolled) return;
    const lift: number = floor + TRANSFER.sole * scale - foot.toe.getWorldPosition(foot.at).y;
    if (lift > 0) foot.leg.place(offset.set(0, Math.min(lift, TRANSFER.clearance * scale), 0), 1);
  };

  const shift = (floor: number): void => {
    if (left === null || right === null || elapsed >= TRANSFER.settle) return;
    left.toe.getWorldPosition(left.at);
    right.toe.getWorldPosition(right.at);
    const along: number = offset.subVectors(left.at, right.at).dot(force);
    unloaded ??= along < 0 ? left : right;
    const foot: Boot = unloaded;
    const plant: number = 1 - easeInOut(((foot.at.y - floor) / scale - TRANSFER.grounded) / TRANSFER.release);
    const share: number = easeInOut((foot === left ? -along : along) / (scale * TRANSFER.stance));
    const pressure: number = easeInOut(elapsed < TRANSFER.rise ? elapsed / TRANSFER.rise : (TRANSFER.settle - elapsed) / (TRANSFER.settle - TRANSFER.rise));
    const pitch: number = Math.min(TRANSFER.limit, strength * TRANSFER.roll) * pressure * share * plant;
    if (pitch < TRANSFER.rest) return;
    lever.subVectors(foot.at, foot.ankle.getWorldPosition(offset));
    axis.set(lever.z, 0, -lever.x);
    if (axis.lengthSq() < TRANSFER.rest ** 2) return;
    axis.normalize();
    offset.copy(lever).applyAxisAngle(axis, pitch).negate().add(lever);
    if (!foot.leg.place(offset, 1)) return;
    foot.base.copy(foot.toe.quaternion);
    turnInWorld(foot.ankle, axis, pitch, spare);
    turnInWorld(foot.toe, axis, -pitch, spare);
    rolled = foot;
  };

  return {
    restore,
    strike(x: number, z: number, amount: number, side: number): void {
      velocity.addScaledVector(axis.set(-z, -side * TRANSFER.twist, x), amount * TRANSFER.lag);
      if (elapsed < TRANSFER.rise) return;
      unloaded = null;
      elapsed = 0;
      strength = amount;
      force.set(x, 0, z);
      parry?.strike(force, strength);
    },
    step(dt: number): void {
      elapsed += dt;
      if (tilt.lengthSq() === 0 && velocity.lengthSq() === 0) return;
      const decay: number = Math.exp(-TRANSFER.damping * dt);
      const cosine: number = Math.cos(TRANSFER.frequency * dt) * decay;
      const sine: number = Math.sin(TRANSFER.frequency * dt) * decay;
      axis.copy(tilt);
      tilt.multiplyScalar(cosine).addScaledVector(velocity, sine / TRANSFER.frequency);
      velocity.multiplyScalar(cosine).addScaledVector(axis, -sine * TRANSFER.frequency);
      if (tilt.lengthSq() + velocity.lengthSq() < TRANSFER.rest ** 2) {
        tilt.setScalar(0);
        velocity.setScalar(0);
      }
    },
    apply(floor: number, sweepLeft?: number): void {
      if (applied || rolled !== null) return;
      parry?.apply(sweepLeft);
      const swing: number = Math.min(TRANSFER.maximum, tilt.length());
      if (swing > TRANSFER.rest) {
        base.copy(mantle.quaternion);
        turnInWorld(mantle, axis.copy(tilt).normalize(), swing, spare);
        applied = true;
      }
      shift(floor);
      clear(left, floor);
      clear(right, floor);
    },
    reset(): void {
      restore();
      parry?.reset();
      elapsed = TRANSFER.settle;
      tilt.setScalar(0);
      velocity.setScalar(0);
    },
  };
}
