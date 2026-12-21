import type { RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { ActorPose } from './actor-pose.ts';

const SAMPLE = {
  lag: 0.029,
  cut: 0.85,
  settle: 0.0002,
  still: 0.026,
} as const;

export function sharedGaits(def: RigDef): boolean {
  return def.lift === 0 && (def.id === MAGE_RIG || (def.gaits[0]?.clip === 'Walk_Loop' && def.gaits[1]?.clip === 'Jog_Fwd_Loop'));
}

export type StrideSample = (pose: ActorPose, dt: number, active: boolean, shared?: boolean) => ActorPose;

export function strideSample(): StrideSample {
  let seeded: boolean = false;
  let lastX: number = 0;
  let lastZ: number = 0;
  let x: number = 0;
  let z: number = 0;
  return (pose: ActorPose, dt: number, active: boolean, shared?: boolean): ActorPose => {
    const tracking: boolean = seeded && active;
    const travelX: number = pose.pos.x - lastX;
    const travelZ: number = pose.pos.z - lastZ;
    lastX = pose.pos.x;
    lastZ = pose.pos.z;
    seeded = active;
    const dx: number = pose.pos.x - x;
    const dz: number = pose.pos.z - z;
    if (!tracking || dt <= 0 || (dx === 0 && dz === 0 && pose.gait === 0 && travelX === 0 && travelZ === 0) || Math.hypot(dx, dz) > SAMPLE.cut) {
      x = pose.pos.x;
      z = pose.pos.z;
      return pose;
    }
    const span: number = dt / SAMPLE.lag;
    const blend: number = -Math.expm1(-span);
    const carry: number = 1 - blend / span - blend;
    const stepX: number = dx * blend + travelX * carry;
    const stepZ: number = dz * blend + travelZ * carry;
    x += stepX;
    z += stepZ;
    if (pose.gait === 0 && Math.hypot(x - pose.pos.x, z - pose.pos.z) < SAMPLE.settle) {
      x = pose.pos.x;
      z = pose.pos.z;
      return pose;
    }
    const speed: number = Math.hypot(stepX, stepZ) / dt;
    return { ...pose, ...(shared === true && pose.gait === 0 ? { stoppingIn: 0 } : {}), pos: { x, z }, gait: speed < SAMPLE.still ? 0 : speed };
  };
}
