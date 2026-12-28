import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

interface Link {
  readonly bone: Object3D;
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

export interface StepSiblings {
  sample(): void;
  follow(): void;
  grip(): void;
  restore(): void;
}

interface Branch {
  readonly joint: Object3D;
  readonly links: Link[];
  readonly pivot: Matrix4;
}

export function stepSiblings(hips: Object3D, chest: Object3D, head: Object3D, scope: 'body' | 'secondary' = 'body'): StepSiblings | null {
  if (hips.name !== 'DEF-spine' || hips.parent === null) return null;
  const frame: Object3D = hips.parent;
  const links: Link[] = [];
  const body: Branch[] = [];
  const hands: Branch[] = [];
  const attach = (bone: Object3D, joint: Object3D | undefined, group: Branch[]): void => {
    if (joint === undefined) return;
    let branch: Branch | undefined = group.find((candidate: Branch): boolean => candidate.joint === joint);
    if (branch === undefined) {
      branch = { joint, links: [], pivot: new Matrix4() };
      group.push(branch);
    }
    const link: Link = { bone, position: new Vector3(), rotation: new Quaternion() };
    branch.links.push(link);
    links.push(link);
  };
  for (const bone of frame.children) {
    const name: string = bone.name;
    if (scope === 'secondary' && !name.startsWith('DEF-hair') && !name.startsWith('DEF-pelvis') && !name.startsWith('DEF-breast')) continue;
    if (name.startsWith('DEF-shoulder') || name.startsWith('DEF-upper_arm') || name.startsWith('DEF-breast')) attach(bone, chest, body);
    else if (name.startsWith('DEF-pelvis') || name.startsWith('DEF-thigh') || name.startsWith('DEF-skirt_')) attach(bone, hips, body);
    else if (name.startsWith('DEF-hair')) attach(bone, head, body);
    else if (name === 'DEF-wep_handl') attach(bone, frame.getObjectByName('DEF-handL'), hands);
    else if (name === 'DEF-wep_handr') attach(bone, frame.getObjectByName('DEF-handR'), hands);
  }
  if (links.length === 0) return null;
  const branches: Branch[] = [...body, ...hands];
  const inverse: Matrix4 = new Matrix4();
  const delta: Matrix4 = new Matrix4();
  const turn: Quaternion = new Quaternion();
  const apply = (group: Branch[]): void => {
    for (const branch of group) {
      branch.joint.updateWorldMatrix(true, false);
      delta.multiplyMatrices(inverse, branch.joint.matrixWorld).multiply(branch.pivot);
      turn.setFromRotationMatrix(delta).normalize();
      for (const link of branch.links) {
        link.bone.position.applyMatrix4(delta);
        link.bone.quaternion.premultiply(turn);
      }
    }
  };
  return {
    sample(): void {
      for (const branch of branches) {
        branch.joint.updateWorldMatrix(true, false);
        branch.pivot.copy(branch.joint.matrixWorld).invert().multiply(frame.matrixWorld);
      }
      inverse.copy(frame.matrixWorld).invert();
      for (const link of links) {
        link.position.copy(link.bone.position);
        link.rotation.copy(link.bone.quaternion);
      }
    },
    follow: (): void => apply(body),
    grip: (): void => apply(hands),
    restore(): void {
      for (const link of links) {
        link.bone.position.copy(link.position);
        link.bone.quaternion.copy(link.rotation);
      }
    },
  };
}
