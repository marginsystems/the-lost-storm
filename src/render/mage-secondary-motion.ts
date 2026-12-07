import type { Object3D } from 'three';
import { Bone, PropertyBinding, Quaternion, Vector3 } from 'three';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';

const MOTION = {
  hairAngle: 3 * Math.PI / 180,
  panelAngle: 2 * Math.PI / 180,
  torsoTravel: 0.0012,
  runSpeed: 5.1,
  turnRate: 5,
  longestFrame: 0.1,
  substep: 1 / 120,
} as const;

interface BonePose {
  readonly bone: Bone;
  readonly position: Vector3;
  readonly rotation: Quaternion;
  applied: boolean;
}

interface Chain {
  readonly pivot: Bone;
  readonly followers: readonly BonePose[];
  readonly panel: boolean;
}

export interface MageSecondaryMotion {
  restore(this: void): void;
  step(this: void, dt: number, gait: number, turn: number | null, reduced?: boolean): void;
  setEnabled(enabled: boolean): void;
}

function namedBone(model: Object3D, name: string): Bone | null {
  const node: Object3D | undefined = model.getObjectByName(PropertyBinding.sanitizeNodeName(name)) ?? model.getObjectByName(name);
  return node instanceof Bone ? node : null;
}

function siblingPoses(model: Object3D, names: readonly string[]): BonePose[] {
  const bones: (Bone | null)[] = names.map((name: string): Bone | null => namedBone(model, name));
  const parent: Object3D | null = bones[0]?.parent ?? null;
  if (parent === null || !bones.every((bone: Bone | null): bone is Bone => bone !== null && bone.parent === parent)) return [];
  return bones.map((bone: Bone): BonePose => ({ bone, position: new Vector3(), rotation: new Quaternion(), applied: false }));
}

function chain(model: Object3D, prefix: string, count: number, panel: boolean): Chain | null {
  const names: string[] = Array.from({ length: count }, (_: unknown, index: number): string => `${prefix}.00${index + 1}`);
  const [root, ...followers] = siblingPoses(model, names);
  return root === undefined ? null : { pivot: root.bone, followers, panel };
}

function unit(value: number): number {
  return Math.min(1, Math.max(-1, value));
}

function restingSpring(): Spring {
  return { value: 0, velocity: 0, target: 0 };
}

function remember(pose: BonePose): void {
  pose.position.copy(pose.bone.position);
  pose.rotation.copy(pose.bone.quaternion);
  pose.applied = true;
}

export function createMageSecondaryMotion(model: Object3D): MageSecondaryMotion | null {
  const chains: Chain[] = [
    ...['a', 'b', 'c'].map((part: string): Chain | null => chain(model, `DEF-hair_strand.${part}`, 6, false)),
    ...['l', 'r'].map((part: string): Chain | null => chain(model, `DEF-skirt_back_chain_a.${part}`, 5, true)),
  ].filter((group: Chain | null): group is Chain => group !== null);
  const first: Chain | undefined = chains[0];
  if (first === undefined) return null;

  const head: Bone = namedBone(model, 'DEF-hair.root') ?? first.pivot;
  const waist: Bone = chains.find((group: Chain): boolean => group.panel)?.pivot ?? first.pivot;
  const torso: BonePose[] = siblingPoses(model, ['DEF-breast.L', 'DEF-breast.L.001', 'DEF-breast.R', 'DEF-breast.R.001']);
  const poses: BonePose[] = [...chains.flatMap((group: Chain): readonly BonePose[] => group.followers), ...torso];
  const side: Spring = restingSpring();
  const depth: Spring = restingSpring();
  const torsoLag: Spring = restingSpring();
  const springs: readonly Spring[] = [side, depth, torsoLag];
  const previousHead: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const delta: Quaternion = new Quaternion();
  let previousWaist: number = 0;
  let hasPose: boolean = false;
  let enabled: boolean = false;

  const restore = (): void => {
    for (const pose of poses) {
      if (!pose.applied) continue;
      pose.bone.position.copy(pose.position);
      pose.bone.quaternion.copy(pose.rotation);
      pose.applied = false;
    }
  };
  const reset = (): void => {
    for (const spring of springs) spring.value = spring.velocity = spring.target = 0;
    hasPose = false;
  };
  return {
    restore,
    setEnabled(next: boolean): void {
      if (enabled === next) return;
      enabled = next;
      if (enabled) return;
      restore();
      reset();
    },
    step(dt: number, gait: number, turn: number | null, reduced: boolean = false): void {
      if (!enabled) return;
      restore();
      if (reduced || turn === null || !(dt > 0 && dt <= MOTION.longestFrame)) {
        reset();
        return;
      }
      const headX: number = hasPose ? (head.position.x - previousHead.x) / dt : 0;
      const headZ: number = hasPose ? (head.position.z - previousHead.z) / dt : 0;
      const waistY: number = hasPose ? (waist.position.y - previousWaist) / dt : 0;
      previousHead.copy(head.position);
      previousWaist = waist.position.y;
      hasPose = true;

      const speed: number = Math.min(1, Math.max(0, gait / MOTION.runSpeed));
      springTo(side, unit(turn / (dt * MOTION.turnRate) - headX * 0.35));
      springTo(depth, unit(speed * 0.7 + headZ * 0.3));
      springTo(torsoLag, unit(-waistY * 1.5) * speed);
      const slices: number = Math.ceil(dt / MOTION.substep);
      for (let slice = 0; slice < slices; slice += 1) {
        for (const spring of springs) stepSpring(spring, dt / slices);
      }

      for (const group of chains) {
        const follow: number = group.panel ? Math.max(0, depth.value) : depth.value;
        axis.set(follow, 0, -side.value);
        const length: number = axis.length();
        if (length === 0) continue;
        const limit: number = group.panel ? MOTION.panelAngle : MOTION.hairAngle;
        delta.setFromAxisAngle(axis.multiplyScalar(1 / length), Math.min(1, length) * limit);
        for (const pose of group.followers) {
          remember(pose);
          pose.bone.position.sub(group.pivot.position).applyQuaternion(delta).add(group.pivot.position);
          pose.bone.quaternion.premultiply(delta);
        }
      }
      const torsoOffset: number = speed * unit(torsoLag.value) * MOTION.torsoTravel;
      if (torsoOffset === 0) return;
      for (const pose of torso) {
        remember(pose);
        pose.bone.position.y += torsoOffset;
      }
    },
  };
}
