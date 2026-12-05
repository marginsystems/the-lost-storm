import type { InstancedMesh } from 'three';
import { DynamicDrawUsage, Matrix4, Vector3 } from 'three';

const PROP_FLOAT = {
  drift: 0.23,
  cross: 0.11,
  bob: 0.035,
  turn: 0.16,
  driftRate: 0.43,
  crossRate: 0.27,
  bobRate: 0.91,
  turnRate: 0.38,
  phaseX: 0.71,
  phaseZ: 1.13,
} as const;

interface FloatPose {
  readonly at: Vector3;
  readonly phase: number;
  readonly rest: Matrix4;
}

export type PropFloatUpdate = (time: number) => void;

export function createPropFloat(mesh: InstancedMesh, placements: readonly Matrix4[], objectMatrix: Matrix4): PropFloatUpdate {
  const poses: FloatPose[] = placements.map((rest: Matrix4): FloatPose => {
    const at: Vector3 = new Vector3().setFromMatrixPosition(rest);
    return { at, phase: at.x * PROP_FLOAT.phaseX + at.z * PROP_FLOAT.phaseZ, rest };
  });
  const local: Matrix4 = objectMatrix.clone();
  const matrix: Matrix4 = new Matrix4();
  const bounds = mesh.boundingSphere;
  const shape = mesh.geometry.boundingSphere?.clone().applyMatrix4(local);
  if (bounds !== null && shape !== undefined) {
    let scale: number = 0;
    for (const rest of placements) scale = Math.max(scale, rest.getMaxScaleOnAxis());
    const sweep: number = (shape.center.length() + shape.radius) * scale * 2 * Math.sin(PROP_FLOAT.turn / 2);
    bounds.radius += Math.hypot(PROP_FLOAT.drift, PROP_FLOAT.bob, PROP_FLOAT.cross) + sweep;
  }
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return (time: number): void => {
    let index: number = 0;
    for (const { at, phase, rest } of poses) {
      const x: number = at.x + PROP_FLOAT.drift * Math.sin(time * PROP_FLOAT.driftRate + phase);
      const y: number = at.y + PROP_FLOAT.bob * Math.sin(time * PROP_FLOAT.bobRate + phase);
      const z: number = at.z + PROP_FLOAT.cross * Math.cos(time * PROP_FLOAT.crossRate + phase);
      const turn: number = PROP_FLOAT.turn * Math.sin(time * PROP_FLOAT.turnRate + phase);
      matrix.makeRotationY(turn).multiply(rest).setPosition(x, y, z).multiply(local);
      mesh.setMatrixAt(index, matrix);
      index += 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
