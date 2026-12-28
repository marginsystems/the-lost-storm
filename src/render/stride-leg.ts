import { Matrix3, Quaternion, Vector3, type Object3D } from 'three';

const LEG = {
  minimum: 1e-6,
  poleLimit: 0.012,
  release: 0.00001,
} as const;

export interface StrideLeg {
  place(offset: Vector3, weight: number, pole?: Vector3): boolean;
  restore(): void;
}

function helpers(start: Object3D, end: Object3D): Object3D[] {
  const links: Object3D[] = [];
  for (let link: Object3D | null = end.parent; link !== null && link !== start; link = link.parent) links.push(link);
  return links.toReversed();
}

export function strideLeg(thigh: Object3D, knee: Object3D, foot: Object3D, aim: 'fallback' | 'steer' = 'fallback'): StrideLeg {
  const thighTwists: Object3D[] = helpers(thigh, knee);
  const shinTwists: Object3D[] = helpers(knee, foot);
  const upper: Vector3 = new Vector3();
  const lower: Vector3 = new Vector3();
  const limb: Vector3 = new Vector3();
  const target: Vector3 = new Vector3();
  const bend: Vector3 = new Vector3();
  const joint: Vector3 = new Vector3();
  const inverse: Matrix3 = new Matrix3();
  const first: Quaternion = new Quaternion();
  const second: Quaternion = new Quaternion();
  const ankle: Quaternion = new Quaternion();
  const turn: Quaternion = new Quaternion();
  const kneeBase: Quaternion = new Quaternion();
  const footBase: Quaternion = new Quaternion();
  let applied: boolean = false;

  return {
    place(offset: Vector3, weight: number, pole?: Vector3): boolean {
      if (weight <= 0 || offset.lengthSq() < LEG.release ** 2) return true;
      const parent: Object3D | null = thigh.parent;
      if (parent === null) return false;
      foot.updateWorldMatrix(true, false);
      inverse.setFromMatrix4(parent.matrixWorld).invert();
      first.copy(thigh.quaternion);
      second.copy(knee.quaternion);
      ankle.copy(foot.quaternion);
      kneeBase.copy(first);
      for (const twist of thighTwists) kneeBase.multiply(twist.quaternion);
      footBase.multiplyQuaternions(kneeBase, second);
      for (const twist of shinTwists) footBase.multiply(twist.quaternion);
      joint.setFromMatrixPosition(knee.matrixWorld);
      upper.setFromMatrixPosition(thigh.matrixWorld).sub(joint).negate().applyMatrix3(inverse);
      lower.setFromMatrixPosition(foot.matrixWorld).sub(joint).applyMatrix3(inverse);
      limb.addVectors(upper, lower);
      target.copy(offset).applyMatrix3(inverse).multiplyScalar(weight).add(limb);
      const a: number = upper.length();
      const b: number = lower.length();
      const distance: number = target.length();
      if (Math.min(a, b, distance, limb.length()) < LEG.minimum) return false;
      limb.normalize();
      bend.copy(upper).addScaledVector(limb, -limb.dot(upper));
      if (pole !== undefined && aim === 'steer') {
        joint.copy(pole).applyMatrix3(inverse);
        joint.addScaledVector(limb, -limb.dot(joint)).normalize();
        bend.normalize().lerp(joint, weight).multiplyScalar(a);
      }
      if (bend.length() < a * LEG.poleLimit) {
        if (pole === undefined || aim === 'steer') return false;
        bend.copy(pole).applyMatrix3(inverse);
        bend.addScaledVector(limb, -bend.dot(limb));
        if (bend.lengthSq() < LEG.minimum ** 2) return false;
      }
      target.divideScalar(distance);
      turn.setFromUnitVectors(limb, target);
      bend.normalize().applyQuaternion(turn);
      const reach: number = Math.min(a + b, Math.max(Math.abs(a - b), LEG.minimum, distance));
      const along: number = (a * a - b * b + reach * reach) / (2 * reach);
      const across: number = Math.sqrt(Math.max(0, a * a - along * along));
      joint.copy(target).multiplyScalar(along).addScaledVector(bend, across);
      target.multiplyScalar(reach).sub(joint);
      turn.setFromUnitVectors(upper.normalize(), joint.normalize());
      thigh.quaternion.multiplyQuaternions(turn, first);
      knee.quaternion.multiplyQuaternions(turn, kneeBase).invert();
      turn.setFromUnitVectors(lower.normalize(), target.normalize());
      knee.quaternion.multiply(turn).multiply(kneeBase).multiply(second);
      foot.quaternion.multiplyQuaternions(turn, footBase).invert().multiply(footBase).multiply(ankle);
      applied = true;
      return true;
    },
    restore(): void {
      if (!applied) return;
      thigh.quaternion.copy(first);
      knee.quaternion.copy(second);
      foot.quaternion.copy(ankle);
      applied = false;
    },
  };
}
