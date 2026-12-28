import { Matrix3, Quaternion, Vector3, type Object3D } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { easeInOut } from './motion-blend.ts';

const STEP = {
  pivot: 0.59,
  reverse: Math.PI / 2,
  stationary: 0.06,
  gather: 0.2,
  friction: 4.1,
  pivotLimit: 0.46,
  align: 0.002,
  plant: 0.024,
  clear: 0.102,
  short: 0.053,
  length: 0.51,
  step: 0.146,
  separation: 0.162,
  lift: 0.218,
  force: 0.47,
  load: 0.054,
  transfer: 0.18,
  soften: 0.985,
  aim: 0.19,
  speed: 6.4,
  reach: 1.15,
  plantSpeed: 2.1,
  land: 0.78,
  brace: 0.94,
  reset: 0.72,
  release: 0.64,
  launch: 0.09,
} as const;

interface Limb {
  readonly thigh: Object3D;
  readonly knee: Object3D;
  readonly ankle: Object3D;
  readonly toe: Object3D;
}

interface Foot {
  readonly limb: Limb;
  readonly mark: Vector3;
  readonly at: Vector3;
  readonly anchor: Vector3;
  readonly correction: Vector3;
  readonly base: Quaternion;
  bearing: number;
  heading: number;
  turning: boolean;
  height: number;
  drift: number;
  lift: number;
  rise: number;
}

function foot(limb: Limb): Foot {
  return { limb, mark: new Vector3(), at: new Vector3(), anchor: new Vector3(), correction: new Vector3(), base: new Quaternion(), bearing: 0, heading: 0, turning: false, height: 0, drift: 0, lift: 0, rise: 0 };
}

export interface GuardFootwork {
  readonly left: Vector3;
  readonly right: Vector3;
  step(a: number, b: number, liftLeft: number, liftRight: number, dt: number, leap: number | undefined): void;
  reset(): void;
  restore(): void;
}

export function guardFootwork(root: Object3D, front: Limb, rear: Limb, scale: number): GuardFootwork {
  const left = foot(front);
  const right = foot(rear);
  const toe = new Vector3();
  const knee = new Vector3();
  const hip = new Vector3();
  const pivot = new Vector3();
  const delta = new Vector3();
  const normal = new Vector3();
  const across = new Vector3();
  const matrix = new Matrix3();
  const inverse = new Matrix3();
  const target = new Vector3();
  const up = new Vector3(0, 1, 0);
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const origin = new Vector3();
  let facing: number = 0;
  let planted: boolean = false;
  let moving: Foot | null = null;
  let elapsed: number = 0;

  const measure = (boot: Foot, height: number, rise: number): boolean => {
    const { ankle, toe: ball } = boot.limb;
    boot.at.setFromMatrixPosition(ankle.matrixWorld);
    pivot.copy(boot.mark);
    boot.mark.copy(boot.at).lerp(toe.setFromMatrixPosition(ball.matrixWorld), STEP.pivot).setY(0);
    boot.bearing = Math.atan2(toe.x - boot.at.x, toe.z - boot.at.z);
    boot.rise = rise * scale;
    boot.height = height;
    boot.drift = boot.anchor.distanceTo(boot.mark) / scale;
    return boot.mark.distanceToSquared(pivot) > (scale * STEP.reset) ** 2;
  };

  const reset = (): void => {
    left.correction.setScalar(0);
    right.correction.setScalar(0);
    planted = false;
    moving = null;
  };

  const orient = (boot: Foot, dt: number, load: number): void => {
    const gap: number = angleBetween(boot.bearing, boot.heading);
    const amount: number = dt === 0 ? gap : Math.min(STEP.pivotLimit, Math.max(0, Math.abs(gap) - dt * STEP.friction)) * Math.sign(gap) * load;
    boot.heading = boot.bearing + amount;
    if (Math.abs(amount) < STEP.align) return;
    const { ankle, toe: ball } = boot.limb;
    boot.base.copy(ankle.quaternion);
    boot.turning = true;
    turnInWorld(ankle, up, amount, spare);
    ball.updateWorldMatrix(true, false);
    boot.mark.copy(boot.at).lerp(toe.setFromMatrixPosition(ball.matrixWorld), STEP.pivot).setY(0);
  };

  const fit = (boot: Foot, height: number): void => {
    const { thigh, knee: joint } = boot.limb;
    if (thigh.parent === null) return;
    hip.setFromMatrixPosition(thigh.matrixWorld);
    knee.setFromMatrixPosition(joint.matrixWorld);
    matrix.setFromMatrix4(thigh.parent.matrixWorld);
    inverse.copy(matrix).invert();
    const length: number = STEP.soften * (delta.subVectors(knee, hip).applyMatrix3(inverse).length() + delta.subVectors(boot.at, knee).applyMatrix3(inverse).length());
    delta.subVectors(boot.at, hip).add(pivot);
    delta.y += height;
    const high: number = delta.y;
    delta.applyMatrix3(inverse);
    if (delta.lengthSq() <= length * length) return;
    normal.set(matrix.elements[1], matrix.elements[4], matrix.elements[7]);
    if (normal.lengthSq() <= Number.EPSILON) return;
    normal.multiplyScalar(high / normal.lengthSq());
    const reach: number = Math.sqrt(Math.max(0, length * length - normal.lengthSq()));
    delta.sub(normal).clampLength(0, reach).add(normal).applyMatrix3(matrix);
    pivot.addVectors(hip, delta).sub(boot.at).setY(0);
  };

  const gather = (boot: Foot): void => {
    if (boot.height > STEP.plant || boot.lift > STEP.plant) return;
    pivot.setFromMatrixPosition(boot.limb.thigh.matrixWorld).sub(boot.at).setY(0);
    if (pivot.lengthSq() > (STEP.length * scale) ** 2) return;
    pivot.clampLength(0, STEP.gather * scale);
    fit(boot, boot.rise);
    if (delta.addVectors(boot.mark, pivot).distanceToSquared(boot.anchor) < boot.mark.distanceToSquared(boot.anchor)) boot.correction.copy(pivot);
  };

  const place = (boot: Foot, phase: number, dt: number, weight: number): void => {
    const swing: boolean = moving === boot;
    orient(boot, dt, swing ? weight * (1 - easeInOut(phase * 2)) : weight);
    const stride: number = swing ? easeInOut(boot.anchor.distanceTo(target) / (STEP.length * scale)) : 0;
    const height: number = STEP.short + (STEP.clear - STEP.short) * stride;
    const lift: number = swing && phase < 1 ? Math.sin(phase * Math.PI) * height : 0;
    const desired: number = moving === null && boot.lift > STEP.plant ? boot.height : lift;
    const travel: number = dt * STEP.plantSpeed;
    boot.lift += Math.min(travel, Math.max(-travel, desired - boot.lift));
    const rise: number = (boot.lift - boot.height) * scale;
    pivot.copy(boot.anchor);
    if (swing) {
      const aim: number = 1 - easeInOut((phase - STEP.aim) / (STEP.land - STEP.aim));
      target.add(delta.subVectors(boot.mark, target).clampLength(0, aim * dt * scale * STEP.speed));
      pivot.lerp(target, easeInOut(phase));
      const other = boot === left ? right : left;
      across.setFromMatrixPosition(boot.limb.thigh.matrixWorld).sub(delta.setFromMatrixPosition(other.limb.thigh.matrixWorld)).setY(0).normalize();
      const width: number = delta.subVectors(pivot, boot.mark).add(boot.at).sub(other.at).sub(other.correction).dot(across);
      pivot.addScaledVector(across, Math.max(0, STEP.separation * scale - width) * easeInOut(phase / STEP.lift));
    }
    pivot.sub(boot.mark).clampLength(0, STEP.reach * scale);
    fit(boot, rise + boot.rise);
    boot.correction.copy(pivot).setY(rise).multiplyScalar(weight);
    if (!swing || phase >= 1) boot.anchor.copy(boot.mark).add(pivot);
  };

  return {
    left: left.correction,
    right: right.correction,
    reset,
    restore(): void {
      if (left.turning) left.limb.ankle.quaternion.copy(left.base);
      if (right.turning) right.limb.ankle.quaternion.copy(right.base);
      left.turning = right.turning = false;
    },
    step(a: number, b: number, liftLeft: number, liftRight: number, dt: number, leap: number | undefined): void {
      const movedLeft = measure(left, a, liftLeft);
      const lost = measure(right, b, liftRight) || movedLeft;
      const reverse: boolean = lost && planted && leap === undefined
        && Math.abs(angleBetween(facing, root.rotation.y)) > STEP.reverse
        && root.position.distanceToSquared(origin) < (STEP.stationary * scale) ** 2;
      facing = root.rotation.y;
      origin.copy(root.position);
      if (!planted || lost || Math.min(a, b) > STEP.plant) {
        const swing = moving;
        reset();
        planted = Math.min(a, b) <= STEP.plant;
        left.heading = left.bearing;
        right.heading = right.bearing;
        if (reverse && planted) {
          if (swing !== left) gather(left);
          if (swing !== right) gather(right);
        }
        left.lift = a;
        right.lift = b;
        left.anchor.copy(left.mark).add(left.correction);
        right.anchor.copy(right.mark).add(right.correction);
        return;
      }
      const weight: number = leap === undefined ? 1 : easeInOut((-leap - STEP.launch) / (STEP.release - STEP.launch));
      if (moving === null) {
        const next = left.drift > right.drift ? left : right;
        const support = next === left ? right : left;
        if (leap === undefined || leap < -STEP.brace) {
          if (next.drift > STEP.step && (support.height < STEP.load || next.drift > STEP.force)) moving = next;
          else if (support.drift > STEP.step && next.height < STEP.load) moving = support;
        }
        elapsed = 0;
        if (moving !== null) target.copy(moving.mark);
      }
      if (moving !== null) elapsed += dt;
      const phase: number = Math.min(1, elapsed / STEP.transfer);
      const support = moving === left ? right : left;
      place(support, phase, dt, weight);
      place(support === left ? right : left, phase, dt, weight);
      if (phase === 1) moving = null;
    },
  };
}
