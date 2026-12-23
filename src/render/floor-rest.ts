import { type Object3D, Quaternion, Vector3 } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import { boneNamed } from '../lobby/lobby-life.ts';
import { bodyHull, type JointHull } from './body-hull.ts';

export const FLOOR_REST = {
  trunk: ['torso', 'head'],
  arms: ['arms', 'hands'],
  legs: ['legs', 'feet'],
  give: 0.02,
  raiseMost: 0.24,
  droopMost: 0.35,
  steepFrom: 0.05,
  steepTo: 0.3,
  shortest: 1e-4,
  follow: 0.07,
  dip: 0.02,
} as const;

interface RestJoint {
  readonly node: Object3D;
  readonly next: readonly RestJoint[];
  readonly hull: JointHull;
  readonly swing: Vector3;
  readonly before: Quaternion;
  readonly after: Quaternion;
  turned: boolean;
}

interface Settling {
  readonly ground: number;
  readonly share: number;
  readonly pace: number;
  readonly onward: boolean;
}

export interface FloorBody {
  readonly trunk: readonly RestJoint[];
  readonly arms: readonly RestJoint[];
  readonly legs: readonly RestJoint[];
}

export interface FloorRest {
  apply(dt: number, floor: number, share: number, size: number): void;
  hold(): void;
  undo(): void;
}

export const NOTHING_RESTS: FloorBody = { trunk: [], arms: [], legs: [] };

const from: Vector3 = new Vector3();
const spot: Vector3 = new Vector3();
const lowest: Vector3 = new Vector3();
const axis: Vector3 = new Vector3();
const goal: Vector3 = new Vector3();
const turn: Quaternion = new Quaternion();
const held: Quaternion = new Quaternion();
const heldBack: Quaternion = new Quaternion();
let swung: boolean = false;

function smooth(low: number, high: number, value: number): number {
  const at: number = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return at * at * (3 - 2 * at);
}

function restJoint(node: Object3D, next: readonly RestJoint[], hullOf: (joint: Object3D, next?: Object3D) => JointHull): RestJoint {
  return { node, next, hull: hullOf(node, next[0]?.node), swing: new Vector3(), before: new Quaternion(), after: new Quaternion(), turned: false };
}

function bonesOf(root: Object3D, def: Pick<RigDef, 'bodyParts'>, parts: readonly string[]): Object3D[] {
  return parts.flatMap((part: string): readonly string[] => def.bodyParts[part] ?? []).flatMap((name: string): Object3D[] => {
    const bone: Object3D | null = boneNamed(root, name);
    return bone === null ? [] : [bone];
  });
}

export function floorBody(root: Object3D, def: Pick<RigDef, 'bodyParts' | 'private'>): FloorBody {
  if (def.private === undefined) return NOTHING_RESTS;
  const hullOf: (joint: Object3D, next?: Object3D) => JointHull = bodyHull(root);
  const spine: readonly Object3D[] = bonesOf(root, def, FLOOR_REST.trunk);
  const splits = (bone: Object3D): boolean => bone.children.some((child: Object3D): boolean => spine.includes(child));
  const chains = (bones: readonly Object3D[]): RestJoint[] => {
    const named: ReadonlySet<Object3D> = new Set<Object3D>(bones.filter((bone: Object3D): boolean => !splits(bone)));
    const chain = (node: Object3D): RestJoint => restJoint(node, node.children.filter((child: Object3D): boolean => named.has(child)).map(chain), hullOf);
    return [...named].filter((bone: Object3D): boolean => bone.parent === null || !named.has(bone.parent)).map(chain);
  };
  const lower: readonly Object3D[] = bonesOf(root, def, FLOOR_REST.legs);
  return {
    trunk: [...lower.filter(splits), ...spine].map((bone: Object3D): RestJoint => restJoint(bone, [], hullOf)),
    arms: chains(bonesOf(root, def, FLOOR_REST.arms)),
    legs: chains(lower),
  };
}

function putBack(joint: RestJoint): void {
  if (joint.turned && joint.node.quaternion.equals(joint.after)) joint.node.quaternion.copy(joint.before);
  joint.turned = false;
  for (const child of joint.next) putBack(child);
}

function still(joint: RestJoint): void {
  putBack(joint);
  joint.swing.set(0, 0, 0);
  for (const child of joint.next) still(child);
}

function lowestOf(joint: RestJoint, points: readonly Vector3[], low: number): number {
  let least: number = low;
  for (const point of points) {
    spot.copy(point).applyMatrix4(joint.node.matrixWorld);
    if (swung) spot.sub(from).applyQuaternion(turn).add(from);
    if (spot.y >= least) continue;
    least = spot.y;
    lowest.copy(spot);
  }
  return least;
}

function touching(joint: RestJoint): readonly Vector3[] {
  return joint.next.length === 0 ? joint.hull.all : joint.hull.flesh;
}

function lowestBelow(joint: RestJoint, low: number): number {
  let least: number = lowestOf(joint, touching(joint), low);
  for (const child of joint.next) least = lowestBelow(child, least);
  return least;
}

function lowestBeyond(joint: RestJoint): number {
  let least: number = Infinity;
  for (const child of joint.next) least = lowestBelow(child, least);
  return least;
}

function lowestHeld(joint: RestJoint): number {
  let least: number = lowestOf(joint, touching(joint), Infinity);
  for (const child of joint.next) least = lowestOf(child, child.next.length === 0 ? child.hull.all : child.hull.beside, least);
  return least;
}

function swingTo(rise: number, most: number): void {
  lowest.sub(from);
  const length: number = lowest.length();
  const flat: number = Math.hypot(lowest.x, lowest.z);
  if (length < FLOOR_REST.shortest || flat < FLOOR_REST.shortest) return;
  const wanted: number = Math.asin(Math.min(1, Math.max(-1, (lowest.y + rise) / length))) - Math.asin(lowest.y / length);
  goal.set(-lowest.z / flat, 0, lowest.x / flat).multiplyScalar(Math.max(-most, wanted) * smooth(FLOOR_REST.steepFrom, FLOOR_REST.steepTo, flat / length));
}

function afterSwing(measure: () => number): number {
  const angle: number = goal.length();
  if (angle < FLOOR_REST.shortest) return Infinity;
  turn.setFromAxisAngle(axis.copy(goal).divideScalar(angle), angle);
  swung = true;
  const low: number = measure();
  swung = false;
  return low;
}

function follow(joint: RestJoint, share: number, pace: number): void {
  const { node, swing } = joint;
  swing.lerp(goal.multiplyScalar(share), pace);
  const angle: number = swing.length();
  if (angle < FLOOR_REST.shortest) return;
  turn.setFromAxisAngle(axis.copy(swing).divideScalar(angle), angle);
  if (node.parent === null) held.identity();
  else node.parent.getWorldQuaternion(held);
  heldBack.copy(held).invert();
  joint.before.copy(node.quaternion);
  node.quaternion.premultiply(held).premultiply(turn).premultiply(heldBack);
  joint.after.copy(node.quaternion);
  joint.turned = true;
  node.updateWorldMatrix(false, true);
}

function settle(joint: RestJoint, fall: number, floor: Settling): void {
  const { ground, share, pace, onward } = floor;
  from.setFromMatrixPosition(joint.node.matrixWorld);
  goal.set(0, 0, 0);
  const whole = (): number => lowestBelow(joint, Infinity);
  const own = (): number => lowestHeld(joint);
  const clear: number = fall > 0 ? lowestBeyond(joint) - ground : 0;
  if (clear > 0 && clear < Infinity) {
    swingTo(-Math.min(fall, clear), FLOOR_REST.droopMost);
    const after: number = afterSwing(whole);
    if (after < ground - FLOOR_REST.dip && after < whole()) goal.set(0, 0, 0);
  } else {
    const low: number = own();
    if (low < ground) swingTo(ground - low, 0);
    if (low < ground && afterSwing(own) < low) goal.set(0, 0, 0);
  }
  follow(joint, share, pace);
  for (const child of joint.next) settle(child, onward && child.next.length > 0 ? fall : 0, floor);
}

export function createFloorRest(root: Object3D, body: FloorBody): FloorRest {
  const limbs: readonly RestJoint[] = [...body.arms, ...body.legs];
  let raised: number = 0;
  return {
    apply(dt: number, floor: number, share: number, size: number): void {
      for (const limb of limbs) putBack(limb);
      if (body.trunk.length === 0) return;
      const ground: number = floor - FLOOR_REST.give * size;
      const pace: number = -Math.expm1(-dt / FLOOR_REST.follow);
      root.updateMatrixWorld(true);
      let low: number = ground;
      for (const joint of body.trunk) low = lowestOf(joint, joint.hull.flesh, low);
      raised += (Math.min(FLOOR_REST.raiseMost * size, ground - low) * share - raised) * pace;
      root.position.y += raised;
      root.updateMatrixWorld(true);
      for (const arm of body.arms) settle(arm, raised, { ground, share, pace, onward: false });
      for (const leg of body.legs) settle(leg, Infinity, { ground, share, pace, onward: true });
    },
    hold(): void {
      root.position.y += raised;
    },
    undo(): void {
      raised = 0;
      for (const limb of limbs) still(limb);
    },
  };
}
