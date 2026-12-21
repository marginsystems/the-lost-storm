import { Vector3, type Object3D } from 'three';
import { findNode } from './character-loader.ts';

const CONTACT = { clearance: 0.015, heel: 0.085, toe: 0.095, maxRise: 0.22, settle: 1.4 } as const;

interface Sole {
  readonly joint: Object3D;
  readonly point: Vector3;
}

export interface EchoFooting {
  place(dt: number, floorAt: (x: number, z: number) => number, reset: boolean): void;
}

export function echoFooting(root: Object3D, names: readonly string[]): EchoFooting {
  const soles: Sole[] = [];
  const at = new Vector3();
  const floor = root.getWorldPosition(at).y;
  const forward = root.getWorldDirection(new Vector3()).multiplyScalar(root.scale.y);
  for (const name of names) {
    const joint = findNode(root, name);
    if (joint === undefined) continue;
    joint.getWorldPosition(at);
    at.y = floor;
    for (const offset of [-CONTACT.heel, CONTACT.toe]) {
      const point = joint.worldToLocal(at.clone().addScaledVector(forward, offset));
      soles.push({ joint, point });
    }
  }
  let lift = 0;
  return {
    place(dt: number, floorAt: (x: number, z: number) => number, reset: boolean): void {
      let needed = 0;
      let last: Object3D | null = null;
      for (const sole of soles) {
        if (last !== sole.joint) sole.joint.updateWorldMatrix(true, false);
        last = sole.joint;
        at.copy(sole.point).applyMatrix4(sole.joint.matrixWorld);
        needed = Math.max(needed, floorAt(at.x, at.z) + CONTACT.clearance - at.y);
      }
      lift = Math.min(CONTACT.maxRise, Math.max(needed, reset ? 0 : lift - CONTACT.settle * dt));
      root.position.y += lift;
    },
  };
}
