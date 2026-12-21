import type { ActorPose } from './actor-pose.ts';

const SAMPLE = {
  lag: 0.029,
  cut: 0.85,
  settle: 0.0002,
  still: 0.026,
} as const;

export type StrideSample = (pose: ActorPose, dt: number, active: boolean) => ActorPose;

export function strideSample(): StrideSample {
  let previous: ActorPose | null = null;
  let x: number = 0;
  let z: number = 0;
  return (pose: ActorPose, dt: number, active: boolean): ActorPose => {
    const last: ActorPose | null = previous;
    previous = active ? { ...pose, pos: { ...pose.pos } } : null;
    const dx: number = pose.pos.x - x;
    const dz: number = pose.pos.z - z;
    if (!active || last === null || dt <= 0 || Math.hypot(dx, dz) > SAMPLE.cut) {
      x = pose.pos.x;
      z = pose.pos.z;
      return pose;
    }
    const span: number = dt / SAMPLE.lag;
    const blend: number = -Math.expm1(-span);
    const carry: number = 1 - blend / span - blend;
    const stepX: number = dx * blend + (pose.pos.x - last.pos.x) * carry;
    const stepZ: number = dz * blend + (pose.pos.z - last.pos.z) * carry;
    x += stepX;
    z += stepZ;
    if (pose.gait === 0 && Math.hypot(x - pose.pos.x, z - pose.pos.z) < SAMPLE.settle) {
      x = pose.pos.x;
      z = pose.pos.z;
      return pose;
    }
    const speed: number = Math.hypot(stepX, stepZ) / dt;
    return { ...pose, pos: { x, z }, gait: speed < SAMPLE.still ? 0 : speed };
  };
}
