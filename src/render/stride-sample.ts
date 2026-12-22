import type { RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { easeInOut } from './motion-blend.ts';
import type { ActorPose } from './actor-pose.ts';

const SAMPLE = {
  lag: 0.029,
  release: 0.066,
  plant: 0.19,
  supportSpeed: 0.52,
  cut: 0.85,
  settle: 0.0002,
  still: 0.026,
} as const;

export function sharedGaits(def: RigDef): boolean {
  return def.lift === 0 && (def.id === MAGE_RIG || (def.gaits[0]?.clip === 'Walk_Loop' && def.gaits[1]?.clip === 'Jog_Fwd_Loop'));
}

export type StrideSample = (pose: ActorPose, dt: number, active: boolean, shared?: boolean, release?: number) => ActorPose;

export function strideSample(): StrideSample {
  let seeded: boolean = false;
  let lastX: number = 0;
  let lastZ: number = 0;
  let x: number = 0;
  let z: number = 0;
  let support: number = 0;
  let remaining: number = 0;
  return (pose: ActorPose, dt: number, active: boolean, shared?: boolean, release: number = 0): ActorPose => {
    if (!active || shared !== true || dt <= 0) support = 0;
    if (!active && release > 0 && (seeded || remaining > 0) && Math.hypot(pose.pos.x - lastX, pose.pos.z - lastZ) < SAMPLE.cut) {
      const span: number = Math.min(seeded ? SAMPLE.release : remaining, release);
      remaining = Math.max(0, span - dt);
      const share: number = (remaining / span) ** 2;
      x = pose.pos.x + (x - lastX) * share;
      z = pose.pos.z + (z - lastZ) * share;
      lastX = pose.pos.x;
      lastZ = pose.pos.z;
      seeded = false;
      return remaining > 0 ? { ...pose, pos: { x, z } } : pose;
    }
    remaining = 0;
    const tracking: boolean = seeded && active;
    const travelX: number = pose.pos.x - lastX;
    const travelZ: number = pose.pos.z - lastZ;
    lastX = pose.pos.x;
    lastZ = pose.pos.z;
    seeded = active;
    const dx: number = pose.pos.x - x;
    const dz: number = pose.pos.z - z;
    if (tracking && dt <= 0 && travelX === 0 && travelZ === 0) return { ...pose, pos: { x, z } };
    if (!tracking || dt <= 0 || Math.hypot(dx, dz) > SAMPLE.cut) {
      support = 0;
      x = pose.pos.x;
      z = pose.pos.z;
      return pose;
    }
    if (support > 0 && pose.gait === 0) support = Math.max(0, support - dt / SAMPLE.plant);
    if (dx === 0 && dz === 0 && pose.gait === 0 && travelX === 0 && travelZ === 0) {
      return support > 0 ? { ...pose, plant: easeInOut(support) } : pose;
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
      return support > 0 ? { ...pose, plant: easeInOut(support) } : pose;
    }
    const speed: number = Math.hypot(stepX, stepZ) / dt;
    const gait: number = speed < SAMPLE.still ? 0 : speed;
    if (shared === true && pose.gait === 0) return { ...pose, stoppingIn: 0, plant: easeInOut(support), pos: { x, z }, gait };
    if (shared === true) support = Math.min(1, speed / SAMPLE.supportSpeed);
    return { ...pose, pos: { x, z }, gait };
  };
}
