import { Matrix4, PropertyBinding, Quaternion, Vector3 } from 'three';
import type { Color, Object3D } from 'three';
import type { LooseBone } from '../../sim/content/loose-bones.ts';
import type { Chance } from './actor-clips.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import type { Blow } from './body-recoil.ts';
import { BONE_THROW, boneRests, stepBone, throwBone } from './bone-throw.ts';
import type { ThrowFrom, ThrownBone } from './bone-throw.ts';

export const LOOSE_BONES = { settle: 1.6 } as const;

interface Pose {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
}

interface Moved {
  readonly object: Object3D;
  readonly beneath: Pose;
  readonly shown: Pose;
}

interface Piece extends Moved {
  readonly thrown: ThrownBone;
  readonly turn: Quaternion;
  readonly size: Vector3;
  readonly arm: Vector3;
  readonly axis: Vector3;
}

export interface BoneHeap {
  undo(): void;
  resting(): boolean;
  step(dt: number, floor: number, sink: number): void;
}

const world: Matrix4 = new Matrix4();
const inverse: Matrix4 = new Matrix4();
const spot: Vector3 = new Vector3();
const along: Vector3 = new Vector3();
const spin: Quaternion = new Quaternion();

function emptyPose(): Pose {
  return { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) };
}

function copyPose(from: Pose, to: Pose): void {
  to.position.copy(from.position);
  to.quaternion.copy(from.quaternion);
  to.scale.copy(from.scale);
}

function moved(object: Object3D): Moved {
  const beneath: Pose = emptyPose();
  copyPose(object, beneath);
  return { object, beneath, shown: emptyPose() };
}

function setWorld({ object }: Moved, wanted: Matrix4): void {
  const { parent } = object;
  if (parent === null) return;
  parent.updateWorldMatrix(true, false);
  inverse.copy(parent.matrixWorld).invert().multiply(wanted).decompose(object.position, object.quaternion, object.scale);
}

function pieceOf(object: Object3D, { from, thick, to }: LooseBone, body: ThrowFrom, blow: Blow | null, chance: Chance): Piece {
  object.updateWorldMatrix(true, false);
  const [origin, turn, size]: readonly [Vector3, Quaternion, Vector3] = [new Vector3(), new Quaternion(), new Vector3()];
  object.matrixWorld.decompose(origin, turn, size);
  const a: Vector3 = new Vector3(...from).applyMatrix4(object.matrixWorld);
  const b: Vector3 = new Vector3(...to).applyMatrix4(object.matrixWorld);
  const thrown: ThrownBone = throwBone(a, b, thick * size.y, body, blow, chance);
  const arm: Vector3 = origin.sub(a.clone().add(b).multiplyScalar(0.5)).applyQuaternion(turn.clone().invert());
  return { ...moved(object), thrown, turn, size, arm, axis: b.sub(a).normalize() };
}

function follow({ thrown, turn, axis }: Piece, dt: number): void {
  const [a, b] = thrown.ends;
  along.subVectors(b.at, a.at).normalize();
  turn.premultiply(spin.setFromUnitVectors(axis, along));
  turn.premultiply(spin.setFromAxisAngle(along, thrown.roll * dt)).normalize();
  axis.copy(along);
}

function place(piece: Piece, sink: number): void {
  const [a, b] = piece.thrown.ends;
  spot.addVectors(a.at, b.at).multiplyScalar(0.5).add(along.copy(piece.arm).applyQuaternion(piece.turn));
  spot.y -= sink;
  setWorld(piece, world.compose(spot, piece.turn, piece.size));
}

export function createBoneHeap(root: Object3D, bones: readonly LooseBone[], held: readonly Object3D[], floor: number, blow: Blow | null, chance: Chance): BoneHeap {
  root.updateWorldMatrix(true, false);
  const at: Vector3 = new Vector3().setFromMatrixPosition(root.matrixWorld);
  const body: ThrowFrom = { x: at.x, z: at.z, floor, size: root.scale.y };
  const pieces: readonly Piece[] = bones.flatMap((bone: LooseBone): Piece[] => {
    const joint: Object3D | undefined = root.getObjectByName(PropertyBinding.sanitizeNodeName(bone.joint)) ?? root.getObjectByName(bone.joint);
    return joint === undefined ? [] : [pieceOf(joint, bone, body, blow, chance)];
  });
  const carried: readonly Moved[] = held.map(moved);
  const holds: readonly Matrix4[] = held.map((): Matrix4 => new Matrix4());
  const all: readonly Moved[] = [...pieces, ...carried];
  let age: number = 0;
  let done: boolean = false;
  let changed: boolean = false;
  return {
    resting: (): boolean => done,
    undo(): void {
      if (changed) for (const { object, beneath } of all) copyPose(beneath, object);
      changed = false;
    },
    step(dt: number, ground: number, sink: number): void {
      for (const { object, beneath } of all) copyPose(object, beneath);
      changed = true;
      if (done) {
        for (const { object, shown } of all) copyPose(shown, object);
        return;
      }
      for (const [index, { object }] of carried.entries()) {
        object.updateWorldMatrix(true, false);
        holds[index]?.copy(object.matrixWorld);
      }
      age += dt;
      for (const piece of pieces) {
        stepBone(piece.thrown, dt, ground);
        follow(piece, dt);
        place(piece, sink);
      }
      for (const [index, piece] of carried.entries()) {
        const hold: Matrix4 | undefined = holds[index];
        if (hold !== undefined) setWorld(piece, hold);
      }
      done = age >= LOOSE_BONES.settle && pieces.every(({ thrown }: Piece): boolean => boneRests(thrown));
      if (done) for (const { object, shown } of all) copyPose(object, shown);
    },
  };
}

export function crumbling(view: ActorView, chance: Chance = Math.random): ActorView {
  const { rig } = view;
  const { loose } = rig.def;
  if (loose === undefined) return view;
  let heap: BoneHeap | null = null;
  let blow: Blow | null = null;
  let falling: 'no' | 'struck' | 'long ago' = 'no';
  return {
    ...view,
    atRest: (): boolean => view.atRest() && heap?.resting() === true,
    hit(color: Color, strength: number, stagger: boolean, by: Blow | null = null): void {
      if (by !== null) blow = by;
      view.hit(color, strength, stagger, by);
    },
    die(thrown: boolean = false): void {
      if (falling === 'no') falling = thrown ? 'struck' : 'long ago';
      view.die(thrown);
    },
    revive(): void {
      heap?.undo();
      heap = null;
      blow = null;
      falling = 'no';
      view.revive();
    },
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      heap?.undo();
      view.sync(dt, actor, options);
      if (falling === 'no') return;
      const sink: number = options.sink ?? 0;
      const fresh: boolean = heap === null;
      heap ??= createBoneHeap(rig.root, loose, rig.inHands?.() ?? [], options.floor, blow, chance);
      heap.step(fresh && falling === 'long ago' ? BONE_THROW.longest : dt, options.floor, sink);
    },
  };
}
