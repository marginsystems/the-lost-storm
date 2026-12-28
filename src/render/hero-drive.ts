import { Quaternion, Vector3, type Object3D } from 'three';
import type { BodyJoints } from './body-joints.ts';
import { heroStrike, strikeTurn, type Strike } from './hero-strike.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

const DRIVE = {
  glance: 0.048,
  turnLimit: 0.55,
  head: 0.63,
  chest: 0.37,
  counter: 0.65,
  lead: 0.026,
  settle: 0.055,
  release: 0.08,
  handover: 0.47,
  quiet: 0.0004,
} as const;

const FLAT_RIG = {
  chest: ['DEF-spine.003', 'DEF-spine003'],
  carry: ['DEF-upper_arm', 'DEF-shoulder', 'DEF-breast', 'DEF-wep_hand', 'DEF-hair'],
  hair: 'DEF-hair',
} as const;

interface LooseJoint {
  readonly bone: Object3D;
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

interface LooseBody {
  readonly parent: Object3D;
  readonly body: readonly LooseJoint[];
  readonly hair: readonly LooseJoint[];
}

export interface HeroDrive {
  start(animation: string, windup: number, recovery: number, leavingSpin?: boolean, posed?: boolean): void;
  restore(): void;
  step(dt: number, heading: number, turn: number, running: boolean, acting: boolean, enabled?: boolean): void;
}

function looseBody(chest: Object3D): LooseBody | null {
  for (let parent: Object3D | null = chest.parent; parent !== null; parent = parent.parent) {
    const body: LooseJoint[] = [];
    for (const bone of parent.children) {
      if (FLAT_RIG.carry.some((prefix: string): boolean => bone.name.startsWith(prefix))) body.push({ bone, position: new Vector3(), rotation: new Quaternion() });
    }
    if (body.length > 0) return { parent, body, hair: body.filter(({ bone }: LooseJoint): boolean => bone.name.startsWith(FLAT_RIG.hair)) };
  }
  return null;
}

export function createHeroDrive({ upperChest, head }: Pick<BodyJoints, 'upperChest' | 'head'>): HeroDrive {
  const parent: Object3D | undefined = upperChest?.parent ?? undefined;
  const separate: boolean = parent !== undefined && FLAT_RIG.chest.some((name: string): boolean => name === parent.name);
  const chest: Object3D | undefined = separate ? parent : upperChest;
  const loose: LooseBody | null = separate && chest !== undefined ? looseBody(chest) : null;
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const chestBefore: Quaternion = new Quaternion();
  const headBefore: Quaternion = new Quaternion();
  const pivot: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const pose: Vector3 = new Vector3();
  const outgoing: Vector3 = new Vector3();
  let applied: boolean = false;
  let aim: number = 0;
  let strike: Strike | null = null;
  let contact: number = 0;
  let finish: number = 0;
  let elapsed: number = 0;
  let blend: number = 0;
  let joined: number = 0;
  let startAim: number = 0;
  let interrupted: boolean = false;
  let coasting: boolean = false;

  const join = (duration: number, leavingSpin: boolean = false): void => {
    blend = leavingSpin ? duration : Math.min(DRIVE.release, duration * DRIVE.handover);
    coasting = leavingSpin;
    joined = elapsed;
    outgoing.copy(pose);
    startAim = aim;
  };

  const rotate = (bone: Object3D, before: Quaternion, followers: readonly LooseJoint[] | undefined): void => {
    before.copy(bone.quaternion);
    const angle: number = axis.length();
    if (angle === 0) return;
    axis.divideScalar(angle);
    turnInWorld(bone, axis, angle, spare);
    if (loose === null || followers === undefined || followers.length === 0) return;
    loose.parent.worldToLocal(bone.getWorldPosition(pivot));
    loose.parent.getWorldQuaternion(spare.q);
    spare.v.copy(axis).applyQuaternion(spare.q.invert()).normalize();
    spare.turn.setFromAxisAngle(spare.v, angle);
    for (const child of followers) {
      child.bone.position.sub(pivot).applyQuaternion(spare.turn).add(pivot);
      child.bone.quaternion.premultiply(spare.turn);
    }
  };

  return {
    start(animation: string, windup: number, recovery: number, leavingSpin: boolean = false, posed: boolean = false): void {
      elapsed = 0;
      strike = posed ? null : heroStrike(animation);
      contact = windup;
      finish = recovery;
      interrupted = false;
      join(windup, leavingSpin);
    },
    restore(): void {
      if (!applied) return;
      head?.quaternion.copy(headBefore);
      chest?.quaternion.copy(chestBefore);
      if (loose !== null) {
        for (const { bone, position, rotation } of loose.body) {
          bone.position.copy(position);
          bone.quaternion.copy(rotation);
        }
      }
      applied = false;
    },
    step(dt: number, heading: number, turn: number, running: boolean, acting: boolean, enabled: boolean = true): void {
      if (!enabled) {
        if (acting) elapsed += dt;
        pose.setScalar(0);
        aim = 0;
        interrupted = true;
        return;
      }
      if (acting && contact > 0) {
        if (interrupted) {
          join(elapsed < contact ? contact - elapsed : finish);
          interrupted = false;
        }
        elapsed += dt;
        const share: number = blend > 0 ? easeInOut((elapsed - joined) / blend) : 1;
        const carry: number = 1 - (coasting ? share * share : share);
        strikeTurn(pose, strike, elapsed, contact, finish);
        pose.lerp(outgoing, carry);
        aim = startAim * carry;
      } else {
        interrupted = true;
        const want: number = running && dt > 0 ? Math.min(DRIVE.turnLimit, Math.max(-DRIVE.turnLimit, turn * DRIVE.glance / dt)) : 0;
        const gain: number = -Math.expm1(-dt / (Math.abs(want) > Math.abs(aim) ? DRIVE.lead : DRIVE.settle));
        aim += (want - aim) * gain;
        pose.multiplyScalar(Math.exp(-dt / DRIVE.lead));
      }
      if (Math.max(Math.abs(aim), pose.length()) < DRIVE.quiet) return;
      const c: number = Math.cos(heading);
      const s: number = Math.sin(heading);
      const x: number = pose.x * c + pose.z * s;
      const z: number = pose.z * c - pose.x * s;
      if (loose !== null) {
        for (const { bone, position, rotation } of loose.body) {
          position.copy(bone.position);
          rotation.copy(bone.quaternion);
        }
      }
      if (chest !== undefined) {
        axis.set(x, aim * DRIVE.chest + pose.y, z);
        rotate(chest, chestBefore, loose?.body);
      }
      if (head !== undefined) {
        axis.set(-x * DRIVE.counter, aim * DRIVE.head - pose.y * DRIVE.counter, -z * DRIVE.counter);
        rotate(head, headBefore, loose?.hair);
      }
      applied = true;
    },
  };
}
