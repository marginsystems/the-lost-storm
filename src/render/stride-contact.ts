import { Quaternion, Vector3, type Object3D } from 'three';
import { easeInOut } from './motion-blend.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import type { SwordStep } from './sword-reach.ts';

const CONTACT = {
  maleFloor: 0.055,
  femaleFloor: 0.018,
  roll: 0.038,
  reach: 0.085,
  legReach: 0.14,
  plantedReach: 0.19,
  braceReach: 0.69,
  fullLoad: 0.84,
  stanceReach: 0.95,
  reverse: { heel: 0.022, unload: 0.28, settle: 0.142 },
  stanceRelease: 0.65,
  settle: 0.146,
  toeRise: 0.02,
  toeOff: 0.022,
  unbrace: 0.137,
  pivotReach: 0.18,
  transfer: 0.31,
  support: 0.62,
  release: 0.045,
  rollLift: 0.11,
  rollLag: 3,
  rollEase: 1.5,
  flight: 0.96,
  soften: 0.63,
  clearance: 0.012,
  tread: 0.004,
  replant: 0.85,
} as const;

const SOLE = {
  heel: [0.027, 0.012, 0.095],
  back: [0.009, -0.013, 0.093],
  ball: [0.061, 0.046, -0.019],
  tip: [0.023, 0.107, -0.007],
} as const;

function edgeHeight(bone: Object3D, [width, along, depth]: readonly [number, number, number]): number {
  const m = bone.matrixWorld.elements;
  return m[13] + m[5] * along + m[9] * depth - Math.abs(m[1]) * width;
}

export function soleHeight(ankle: Object3D, toe: Object3D): number {
  return Math.min(edgeHeight(ankle, SOLE.heel), edgeHeight(ankle, SOLE.back), edgeHeight(toe, SOLE.ball), edgeHeight(toe, SOLE.tip));
}

interface Adjustment {
  restore(): void;
  apply(floor: number, dt: number, weight: number, shape?: StepShape, feet?: SwordStep, standing?: boolean): void;
}

export interface StepShape {
  readonly gather?: number;
  readonly left: Vector3;
  readonly right: Vector3;
  readonly leftMark: Vector3;
  readonly rightMark: Vector3;
  readonly compact: number;
  readonly plant: number;
  readonly brace: number;
  readonly stepOver: number;
}

export interface StrideContact {
  restore(): void;
  apply(floor: number, dt: number, weight: number, jog: number, shape?: StepShape, feet?: SwordStep, standing?: boolean): void;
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
  const boot: boolean = leg !== null && sample.parent === joint && sample.position.y > 0 && (joint.name === 'foot_l' || joint.name === 'foot_r');
  const reach: number = (leg !== null ? CONTACT.plantedReach : thigh !== null ? CONTACT.legReach : CONTACT.reach) * scale;
  const rotation: Quaternion = new Quaternion();
  const swing: Quaternion = new Quaternion();
  const start: Vector3 = new Vector3();
  const left: boolean = joint.name === 'foot_l' || joint.name === 'DEF-footL';
  const offset: Vector3 = new Vector3();
  let planted: boolean = false;
  let braced: number = 0;
  let airborne: number = 0;
  let stance: number = 0;
  let supportReach: number = 0;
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
    apply(floor: number, dt: number, weight: number, shape?: StepShape, feet?: SwordStep, standing?: boolean): void {
      const parent: Object3D | null = joint.parent;
      if (parent === null || weight <= 0) {
        planted = false;
        airborne = braced = stance = supportReach = 0;
        correction.setScalar(0);
        return;
      }
      sample.getWorldPosition(at);
      if (!hip && shape !== undefined && leg !== null) {
        offset.copy(left ? shape.left : shape.right);
        if (shape.compact > 0) {
          target.subVectors(left ? shape.leftMark : shape.rightMark, at);
          target.y = floor + height * scale - at.y;
          offset.lerp(target, shape.compact);
        }
        offset.y += (floor + height * scale - at.y - offset.y) * shape.brace;
        offset.y += Math.max(0, (left ? 1 : -1) * shape.stepOver);
        if (feet !== undefined && feet.weight > 0) {
          const mark: Vector3 = left ? feet.left : feet.right;
          target.subVectors(mark, at);
          target.y = floor + height * scale - at.y;
          offset.lerp(target, feet.weight);
          offset.y += mark.y;
        }
        at.add(offset);
      } else offset.setScalar(0);
      const rise: number = at.y - floor - height * scale;
      if (hip) {
        correction.set(0, -Math.max(0, rise) * CONTACT.soften, 0);
      } else {
        const sole: number = boot ? soleHeight(joint, sample) + offset.y : Infinity;
        const gather: number = boot && left ? shape?.gather ?? 0 : 0;
        const returning: boolean = boot && !left && feet?.recoveringReverse === true;
        const heel: number = returning ? CONTACT.reverse.heel * stance : 0;
        const toeOff: number = planted ? (Math.max(braced, stance) * CONTACT.toeOff + heel) * scale : 0;
        const support: number = gather > CONTACT.toeRise * scale ? 0 : 1 - easeInOut(Math.min(rise, sole - floor - toeOff) / (CONTACT.roll * scale));
        if (boot) {
          const plantedStrike: boolean = standing === true || shape === undefined || shape.plant > 0;
          stance = (feet?.weight ?? 0) > 0 ? 1 : Math.max(0, stance - dt / (plantedStrike ? CONTACT.stanceRelease : CONTACT.unbrace));
          braced = Math.max(shape?.brace ?? 0, braced - dt / CONTACT.unbrace);
        }
        if (planted && at.distanceToSquared(anchor) > ((CONTACT.replant + stance * CONTACT.stanceReach) * scale) ** 2) {
          planted = false;
          correction.setScalar(0);
        }
        const bearing: boolean = support > CONTACT.support;
        if (bearing && !planted) anchor.copy(at).add(correction);
        if (boot && planted && !bearing && Math.max(shape?.compact ?? 0, braced) > 0) correction.subVectors(anchor, at).setY(0);
        const lifting: boolean = planted && (shape?.brace ?? 0) > CONTACT.support && (left ? 1 : -1) * (shape?.stepOver ?? 0) > 0;
        airborne = boot && !bearing && braced > 0 && (feet?.weight ?? 0) === 0 && (lifting || airborne > 0) ? airborne + dt : 0;
        planted = bearing;
        const pivot: number = shape === undefined ? 0 : Math.max(shape.compact, shape.brace, feet?.weight ?? 0);
        const supportLeg: boolean = boot && (left ? -1 : 1) * (shape?.stepOver ?? 0) > 0;
        supportReach = Math.max(supportLeg ? pivot : 0, supportReach - dt / CONTACT.unbrace);
        const pressure: number = easeInOut(braced / CONTACT.fullLoad);
        const hold: number = Math.max(reach + Math.max(supportReach * CONTACT.transfer, pivot * CONTACT.pivotReach) * scale, pressure * CONTACT.braceReach * scale, stance * CONTACT.stanceReach * scale);
        target.subVectors(anchor, at).setY(0).clampLength(0, hold);
        if (returning && support > 0) {
          const unload: number = 1 - easeInOut((feet?.weight ?? 0) / CONTACT.reverse.unload);
          target.multiplyScalar(Math.exp(-dt * unload / CONTACT.reverse.settle));
        }
        if (standing === true && (shape?.plant ?? 0) === 0) target.multiplyScalar(Math.exp(-dt / CONTACT.settle));
        if (planted) anchor.copy(at).add(target);
        else target.setScalar(0);
        correction.lerp(target, planted ? 1 : -Math.expm1(-dt / CONTACT.release));
        if (leg !== null) {
          correction.y = Math.max(0, floor + CONTACT.clearance * scale - at.y);
          target.copy(correction).multiplyScalar(planted && stance > 0 ? 1 : Math.max(weight, pressure, stance));
          if (airborne > 0 && airborne < CONTACT.rollLift) {
            const phase: number = airborne / CONTACT.rollLift;
            const lag: number = 1 + CONTACT.rollLag * phase ** CONTACT.rollEase * (1 - phase);
            target.x *= lag;
            target.z *= lag;
          }
          if (boot && planted && braced > 0) anchor.copy(at).add(target);
          target.y = Math.max(target.y, floor - at.y);
          if (boot) target.y = Math.max(target.y, floor + CONTACT.tread * scale + gather - sole);
          if (leg.place(target.add(offset), 1)) return;
          at.sub(offset);
          offset.copy(target);
        }
      }
      original.copy(joint.position);
      if (thigh !== null && thigh.parent !== null) {
        rotation.copy(thigh.quaternion);
        thigh.parent.worldToLocal(target.copy(at).addScaledVector(leg === null ? correction : offset, leg === null ? weight : 1)).sub(thigh.position).normalize();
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
    apply(floor: number, dt: number, weight: number, jog: number, shape?: StepShape, stance?: SwordStep, standing?: boolean): void {
      lift?.apply(floor, dt, jog);
      const load: number = standing === true ? 1 : Math.max(weight, shape?.plant ?? 0, stance?.weight ?? 0);
      for (const foot of feet) foot.apply(floor, dt, load, shape, stance, standing);
    },
  };
}
