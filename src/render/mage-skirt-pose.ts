import { Matrix4, type Bone, type Skeleton } from 'three';
import { mageSkirtFlex } from './mage-skirt-lift.ts';

const BONES = { pelvis: 'DEF-spine', left: 'DEF-thighL', right: 'DEF-thighR' } as const;

interface Joint {
  readonly bone: Bone;
  readonly inverse: Matrix4;
}

export interface MageSkirtPose {
  readonly left: number;
  readonly right: number;
  sample(): void;
}

function joint(skeleton: Skeleton, name: string): Joint | null {
  const at: number = skeleton.bones.findIndex((bone: Bone): boolean => bone.name === name);
  const bone: Bone | undefined = skeleton.bones[at];
  const inverse: Matrix4 | undefined = skeleton.boneInverses[at];
  return bone === undefined || inverse === undefined ? null : { bone, inverse };
}

export function createMageSkirtPose(skeleton: Skeleton): MageSkirtPose | null {
  const hips: Joint | null = joint(skeleton, BONES.pelvis);
  const left: Joint | null = joint(skeleton, BONES.left);
  const right: Joint | null = joint(skeleton, BONES.right);
  if (hips === null || left === null || right === null) return null;
  const pelvis = new Matrix4();
  const thigh = new Matrix4();
  const flex = (leg: Joint): number => {
    leg.bone.updateWorldMatrix(true, false);
    thigh.multiplyMatrices(pelvis, leg.bone.matrixWorld).multiply(leg.inverse);
    return mageSkirtFlex(Math.atan2(-thigh.elements[6], thigh.elements[5]));
  };
  let leftLift: number = 0;
  let rightLift: number = 0;
  return {
    get left(): number { return leftLift; },
    get right(): number { return rightLift; },
    sample(): void {
      hips.bone.updateWorldMatrix(true, false);
      pelvis.multiplyMatrices(hips.bone.matrixWorld, hips.inverse).invert();
      leftLift = flex(left);
      rightLift = flex(right);
    },
  };
}
