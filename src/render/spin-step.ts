import { Matrix3, Vector3, type Object3D } from 'three';
import { easeInOut } from './motion-blend.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';

const STEP = {
  span: 0.78,
  swing: 2.25,
  roll: 0.12,
  reach: 0.29,
  travel: 0.055,
  follow: 0.04,
  reset: 1,
  clearance: 0.013,
} as const;

export interface SpinStep {
  apply(angle: number, dt: number, floor: number, weight: number, settle: number, catchStep?: number): void;
  restore(): void;
}

export function spinFootfall(out: Vector3, phase: number, left: boolean, mage: boolean, settle: number): number {
  const arc: number = Math.atan2(Math.sin(phase), Math.cos(phase));
  const distance: number = Math.abs(arc);
  const push: number = 1 - easeInOut((distance - STEP.span) / (STEP.swing - STEP.span));
  const offset: number = arc * push;
  const reach: number = mage ? -0.42 : -0.49;
  const swing: number = easeInOut((distance - STEP.span) / (Math.PI - STEP.span));
  const pivot: number = 1 - easeInOut(distance / STEP.span);
  if (left) out.set(0.12 * pivot, 0.084 * pivot, 0.15 * pivot);
  else out.set(reach * Math.cos(offset) + 0.11 * swing, swing * (mage ? 0.17 : 0.14), reach * Math.sin(offset) - 0.28 * swing);
  out.x += ((left ? 0.23 : -0.32) - out.x) * settle;
  out.y *= 1 - settle;
  out.z += ((left ? 0.24 : -0.14) - out.z) * settle;
  return left ? easeInOut((distance - STEP.span + STEP.roll) / STEP.roll) : 1 - easeInOut((distance - STEP.span) / STEP.roll);
}

export function createSpinStep(root: Object3D, left: boolean, mage: boolean, scale: number): SpinStep | null {
  const side: string = left ? 'l' : 'r';
  const bone = (name: string, other: string): Object3D | undefined => root.getObjectByName(mage ? 'DEF-' + other + side.toUpperCase() : name + '_' + side);
  const hip = bone('thigh', 'thigh');
  const knee = bone('calf', 'shin');
  const foot = bone('foot', 'foot');
  const toe = bone('ball', 'toe');
  if (!hip || !knee || !foot || !toe) return null;
  const leg: StrideLeg = strideLeg(hip, knee, foot, 'steer');
  const point = new Vector3();
  const target = new Vector3();
  const last = new Vector3();
  const drift = new Vector3();
  const pole = new Vector3();
  const world = new Matrix3();
  const anchor = new Vector3();
  const correction = new Vector3();
  let ready: boolean = false;
  let planted: boolean = false;
  return {
    restore: (): void => leg.restore(),
    apply(angle: number, dt: number, floor: number, weight: number, settle: number, catchStep: number = 0): void {
      const pressure: number = spinFootfall(target, angle, left, mage, settle);
      const sweep: number = left ? easeInOut((catchStep - 0.38) / 0.62) : easeInOut(catchStep / 0.58);
      const height: number = target.y + (mage ? 0.019 : 0.022) + Math.sin(sweep * Math.PI) * 0.12;
      target.applyAxisAngle(pole.set(0, 1, 0), root.rotation.y).multiplyScalar(scale).add(root.position);
      target.setY(floor + height * scale);
      const moved: boolean = ready && last.distanceToSquared(root.position) < STEP.reset * scale ** 2;
      if (!moved || weight <= 0) {
        planted = false;
        drift.setScalar(0);
        correction.setScalar(0);
      } else if (dt > 0) {
        point.subVectors(root.position, last).setY(0).multiplyScalar(1 / dt);
        drift.lerp(point, -Math.expm1(-dt / STEP.follow));
      }
      last.copy(root.position);
      ready = weight > 0;
      if (!ready) return;
      const support: boolean = catchStep > 0 ? sweep < 0.04 || sweep > 0.96 : pressure > 0.94 && settle < 0.04;
      if (dt > 0 || !moved) {
        const ahead: number = left ? Math.sin(angle) : -Math.sin(angle);
        const approach: number = easeInOut((ahead - 0.04) / 0.6) * (1 - settle);
        point.copy(drift).multiplyScalar(STEP.travel * approach).clampLength(0, STEP.reach * scale);
        if (support && !planted) anchor.copy(target).add(point);
        if (support) {
          correction.subVectors(anchor, target).setY(0).clampLength(0, STEP.reach * scale);
          anchor.copy(target).add(correction);
        } else correction.lerp(point, -Math.expm1(-dt / STEP.follow));
        planted = support;
      }
      target.add(correction);
      toe.getWorldPosition(point);
      root.parent?.worldToLocal(point);
      target.sub(point);
      const toeHeight: number = point.y;
      foot.getWorldPosition(point);
      root.parent?.worldToLocal(point);
      const lowest: number = Math.min(toeHeight, point.y);
      target.y = Math.max(target.y, (floor + STEP.clearance * scale - lowest) / weight);
      if (root.parent) target.applyMatrix3(world.setFromMatrix4(root.parent.matrixWorld));
      pole.set(left ? 0.24 : -0.45, 0, 1).transformDirection(root.matrixWorld);
      leg.place(target, weight, pole);
    },
  };
}
