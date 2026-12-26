import { Quaternion, Vector3, type Object3D } from 'three';
import type { BodyJoints } from './body-joints.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

const DRIVE = {
  glance: 0.048,
  turnLimit: 0.55,
  head: 0.63,
  chest: 0.37,
  counter: 0.54,
  lead: 0.026,
  settle: 0.055,
  release: 0.08,
  quiet: 0.0004,
  light: 0.082,
  heavy: 0.14,
  cast: 0.068,
  gather: 0.6,
  follow: 0.79,
  finish: 0.24,
  reach: 0.32,
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

interface DriveJoint {
  readonly bone: Object3D;
  readonly before: Quaternion;
}

export interface HeroDrive {
  start(animation: string, windup: number, recovery: number): void;
  restore(): void;
  step(dt: number, heading: number, turn: number, running: boolean, acting: boolean): void;
}

function driveJoint(bone: Object3D | undefined): DriveJoint | null {
  return bone === undefined ? null : { bone, before: new Quaternion() };
}

function exertion(animation: string): number {
  if (animation.startsWith('slam')) return DRIVE.heavy;
  if (animation === 'attack' || animation.startsWith('attack_') || animation === 'sweep') return DRIVE.light;
  if (animation === 'cast' || animation.startsWith('cast_')) return DRIVE.cast;
  return 0;
}

function pulse(phase: number, peak: number): number {
  return easeInOut(phase <= peak ? phase / peak : (1 - phase) / (1 - peak));
}

export function createHeroDrive(joints: Pick<BodyJoints, 'upperChest' | 'head'>): HeroDrive {
  const head: DriveJoint | null = driveJoint(joints.head);
  const chest: DriveJoint | null = driveJoint(joints.upperChest);
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const side: Vector3 = new Vector3();
  let applied: boolean = false;
  let aim: number = 0;
  let power: number = 0;
  let contact: number = 0;
  let finish: number = 0;
  let elapsed: number = 0;
  let blend: number = 0;
  let startPitch: number = 0;
  let startAim: number = 0;
  let pitch: number = 0;

  return {
    start(animation: string, windup: number, recovery: number): void {
      elapsed = 0;
      power = windup > 0 ? exertion(animation) : 0;
      contact = windup;
      finish = Math.min(DRIVE.finish, recovery);
      blend = Math.min(DRIVE.release, windup);
      startPitch = pitch;
      startAim = aim;
    },
    restore(): void {
      if (!applied) return;
      if (head !== null) head.bone.quaternion.copy(head.before);
      if (chest !== null) chest.bone.quaternion.copy(chest.before);
      applied = false;
    },
    step(dt: number, heading: number, turn: number, running: boolean, acting: boolean): void {
      if (acting && contact > 0) {
        elapsed += dt;
        const carry: number = 1 - easeInOut(elapsed / blend);
        const load: number = elapsed < contact ? -pulse(elapsed / contact, DRIVE.gather) : 0;
        const strike: number = finish > 0 && elapsed >= contact ? pulse((elapsed - contact) / finish, DRIVE.reach) * DRIVE.follow : 0;
        pitch = startPitch * carry + power * (load + strike);
        aim = startAim * carry;
      } else if (running) {
        contact = 0;
        if (dt > 0) {
          const want: number = Math.min(DRIVE.turnLimit, Math.max(-DRIVE.turnLimit, turn * DRIVE.glance / dt));
          const gain: number = -Math.expm1(-dt / (Math.abs(want) > Math.abs(aim) ? DRIVE.lead : DRIVE.settle));
          aim += (want - aim) * gain;
          pitch *= Math.exp(-dt / DRIVE.settle);
        }
      } else {
        aim = pitch = contact = 0;
      }
      if (Math.max(Math.abs(aim), Math.abs(pitch)) < DRIVE.quiet) return;
      side.set(Math.cos(heading), 0, -Math.sin(heading));
      if (chest !== null) {
        chest.before.copy(chest.bone.quaternion);
        turnInWorld(chest.bone, UP, aim * DRIVE.chest, spare);
        turnInWorld(chest.bone, side, pitch, spare);
      }
      if (head !== null) {
        head.before.copy(head.bone.quaternion);
        turnInWorld(head.bone, UP, aim * DRIVE.head, spare);
        turnInWorld(head.bone, side, -pitch * DRIVE.counter, spare);
      }
      applied = true;
    },
  };
}
