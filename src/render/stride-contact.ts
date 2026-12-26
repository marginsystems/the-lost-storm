import { Quaternion, Vector3, type Object3D } from 'three';
import { easeInOut } from './motion-blend.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';

const CONTACT = {
  maleFloor: 0.055,
  femaleFloor: 0.018,
  roll: 0.038,
  reach: 0.085,
  legReach: 0.14,
  plantedReach: 0.19,
  support: 0.62,
  release: 0.045,
  flight: 0.96,
  soften: 0.63,
  clearance: 0.012,
  replant: 0.85,
} as const;

interface Adjustment {
  restore(): void;
  apply(floor: number, dt: number, weight: number): void;
}

export interface StrideContact {
  restore(): void;
  apply(floor: number, dt: number, weight: number, jog: number): void;
}

function legOf(joint: Object3D): Object3D | null {
  let leg: Object3D | null = joint.parent;
  while (leg !== null && !['thigh_l', 'thigh_r', 'DEF-thighL', 'DEF-thighR'].includes(leg.name)) leg = leg.parent;
  return leg;
}

function fittedLeg(thigh: Object3D, foot: Object3D): StrideLeg | null {
  for (let knee: Object3D | null = foot.parent; knee !== null && knee !== thigh; knee = knee.parent) {
    if (['calf_l', 'calf_r', 'DEF-shinL', 'DEF-shinR'].includes(knee.name)) return strideLeg(thigh, knee, foot);
  }
  return null;
}

function adjustment(joint: Object3D, sample: Object3D, height: number, hip: boolean, scale: number, articulate: boolean): Adjustment {
  const original: Vector3 = new Vector3();
  const at: Vector3 = new Vector3();
  const anchor: Vector3 = new Vector3();
  const correction: Vector3 = new Vector3();
  const target: Vector3 = new Vector3();
  const thigh: Object3D | null = hip ? null : legOf(joint);
  const leg: StrideLeg | null = articulate && thigh !== null ? fittedLeg(thigh, joint) : null;
  const reach: number = (leg !== null ? CONTACT.plantedReach : thigh !== null ? CONTACT.legReach : CONTACT.reach) * scale;
  const rotation: Quaternion = new Quaternion();
  const swing: Quaternion = new Quaternion();
  const start: Vector3 = new Vector3();
  let planted: boolean = false;
  let applied: boolean = false;
  return {
    restore(): void {
      leg?.restore();
      if (applied) {
        joint.position.copy(original);
        thigh?.quaternion.copy(rotation);
      }
      applied = false;
    },
    apply(floor: number, dt: number, weight: number): void {
      const parent: Object3D | null = joint.parent;
      if (parent === null || weight <= 0) {
        planted = false;
        correction.setScalar(0);
        return;
      }
      sample.getWorldPosition(at);
      const rise: number = at.y - floor - height * scale;
      if (hip) {
        correction.set(0, -Math.max(0, rise) * CONTACT.soften, 0);
      } else {
        const support: number = 1 - easeInOut(rise / (CONTACT.roll * scale));
        if (planted && at.distanceToSquared(anchor) > (CONTACT.replant * scale) ** 2) {
          planted = false;
          correction.setScalar(0);
        }
        if (support > CONTACT.support && !planted) anchor.copy(at).add(correction);
        planted = support > CONTACT.support;
        target.subVectors(anchor, at).setY(0).clampLength(0, reach);
        if (planted) anchor.copy(at).add(target);
        else target.setScalar(0);
        correction.lerp(target, planted ? 1 : -Math.expm1(-dt / CONTACT.release));
        if (leg !== null) {
          correction.y = Math.max(0, floor + CONTACT.clearance * scale - at.y);
          if (leg.place(correction, weight)) return;
        }
      }
      original.copy(joint.position);
      if (thigh !== null && thigh.parent !== null) {
        rotation.copy(thigh.quaternion);
        thigh.parent.worldToLocal(target.copy(at).addScaledVector(correction, weight)).sub(thigh.position).normalize();
        thigh.parent.worldToLocal(start.copy(at)).sub(thigh.position).normalize();
        swing.setFromUnitVectors(start, target);
        thigh.quaternion.premultiply(swing);
        applied = true;
        return;
      }
      joint.getWorldPosition(target).addScaledVector(correction, weight);
      joint.position.copy(parent.worldToLocal(target));
      applied = true;
    },
  };
}

export function strideContact(root: Object3D, scale: number = 1, articulate: boolean = false): StrideContact {
  const feet: Adjustment[] = [];
  for (const [foot, toe, height] of [
    ['foot_l', 'ball_l', CONTACT.maleFloor], ['foot_r', 'ball_r', CONTACT.maleFloor],
    ['DEF-footL', 'DEF-toeL', CONTACT.femaleFloor], ['DEF-footR', 'DEF-toeR', CONTACT.femaleFloor],
  ] as const) {
    const ankle: Object3D | undefined = root.getObjectByName(foot);
    const tip: Object3D | undefined = root.getObjectByName(toe);
    if (ankle !== undefined && tip !== undefined) feet.push(adjustment(ankle, tip, height, false, scale, articulate));
  }
  const pelvis: Object3D | undefined = root.getObjectByName('pelvis');
  const lift: Adjustment | null = pelvis === undefined ? null : adjustment(pelvis, pelvis, CONTACT.flight, true, scale, false);
  return {
    restore(): void {
      lift?.restore();
      for (const foot of feet) foot.restore();
    },
    apply(floor: number, dt: number, weight: number, jog: number): void {
      lift?.apply(floor, dt, jog);
      for (const foot of feet) foot.apply(floor, dt, weight);
    },
  };
}
