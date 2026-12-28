import { Line3, type Object3D, Vector3 } from 'three';
import { type Blade, type BladeRig, heldBlade } from './blade-sampler.ts';

export type BladeImpact = (sourceId: number, targetId: number) => Vector3 | null;

const IMPACT = {
  reach: 0.32,
  edge: 0.98,
  joints: [
    'pelvis', 'spine_01', 'spine_02', 'spine_03', 'Head',
    'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r',
    'hand_l', 'hand_r', 'thigh_l', 'thigh_r',
  ],
} as const;

function targets(model: Object3D): readonly Object3D[] {
  const found: Object3D[] = [];
  for (const name of IMPACT.joints) {
    const joint: Object3D | undefined = model.getObjectByName(name);
    if (joint !== undefined) found.push(joint);
  }
  return found;
}

export function bladeImpact(find: (id: number) => BladeRig | undefined): BladeImpact {
  const bodies = new WeakMap<Object3D, readonly Object3D[]>();
  const line = new Line3();
  const at = new Vector3();
  const near = new Vector3();
  return (sourceId: number, targetId: number): Vector3 | null => {
    const source = find(sourceId);
    const target = find(targetId);
    if (source === undefined || target === undefined || source === target || !source.root.visible || !target.root.visible) return null;
    const blade: Blade | null = heldBlade(source);
    if (blade === null || !blade.holder.visible) return null;
    let joints = bodies.get(target.model);
    if (joints === undefined) {
      joints = targets(target.model);
      bodies.set(target.model, joints);
    }
    if (joints.length === 0) return null;
    blade.holder.updateWorldMatrix(true, false);
    line.start.copy(blade.hilt).applyMatrix4(blade.holder.matrixWorld);
    line.end.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
    let distance: number = (IMPACT.reach * target.root.scale.y) ** 2;
    let part: number = -1;
    for (const joint of joints) {
      if (!joint.visible) continue;
      joint.getWorldPosition(at);
      const t: number = line.closestPointToPointParameter(at, true);
      const gap: number = line.at(t, near).distanceToSquared(at);
      if (gap < distance) {
        distance = gap;
        part = t;
      }
    }
    return part < 0 ? null : line.at(Math.min(part, IMPACT.edge), new Vector3());
  };
}
