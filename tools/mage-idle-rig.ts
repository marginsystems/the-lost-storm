import type { Accessor, Animation, AnimationChannel, Document, Node } from '@gltf-transform/core';
import { Matrix4, Quaternion, Vector3 } from 'three';

export type Side = 'L' | 'R';
export const SIDES: readonly [Side, Side] = ['L', 'R'];

export interface Joint {
  readonly name: string;
  readonly parent: string | null;
  readonly place: Vector3;
}

export interface Local {
  readonly place: Vector3;
  readonly turn: Quaternion;
}

export type Locals = ReadonlyMap<string, Local>;
export type Worlds = Map<string, Matrix4>;

export interface Skeleton {
  readonly joints: readonly Joint[];
  readonly nodes: ReadonlyMap<string, Node>;
}

export interface Hold {
  readonly at: Vector3;
  readonly fingers: Vector3;
  readonly palm: Vector3;
  readonly elbow: Vector3;
  readonly onHips: number;
}

export interface Step {
  readonly at: Vector3;
  readonly turn: number;
  readonly knee: number;
}

export interface Turns {
  readonly roll: number;
  readonly yaw: number;
  readonly pitch: number;
}

export interface BodyPose {
  readonly shift: Vector3;
  readonly hips: Turns;
  readonly chest: Turns;
  readonly head: Turns;
  readonly breath: number;
  readonly sweep: number;
  readonly shoulders: Readonly<Record<Side, number>>;
  readonly feet: Readonly<Record<Side, Step>>;
  readonly hands: Readonly<Record<Side, Hold | null>>;
}

export interface BodyBase {
  readonly skeleton: Skeleton;
  readonly locals: Locals;
  readonly worlds: Worlds;
  readonly fingers: Readonly<Record<Side, Locals>>;
}

export const RIG = {
  spine: ['DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003'],
  neck: ['DEF-spine.004', 'DEF-spine.005', 'DEF-spine.006'],
  kneeFollow: 0.6,
  armReach: 0.985,
  breathPitch: 0.02,
  breathLift: 0.004,
  hairHeadShare: [1, 0.94, 0.84, 0.72, 0.6, 0.5],
  sweepOut: 0.5,
  sweepBack: 0.32,
  forearmTwist: 0.5,
  upperTwist: 0.5,
} as const;

const RIGHT: Vector3 = new Vector3(1, 0, 0);
const UP: Vector3 = new Vector3(0, 1, 0);
const AHEAD: Vector3 = new Vector3(0, 0, 1);
const FINGER: RegExp = /^DEF-(?:f_|thumb|palm)/;

export function placeOf(matrix: Matrix4): Vector3 {
  return new Vector3().setFromMatrixPosition(matrix);
}

export function turnOf(matrix: Matrix4): Quaternion {
  return new Quaternion().setFromRotationMatrix(matrix);
}

function posed(turn: Quaternion, place: Vector3): Matrix4 {
  return new Matrix4().compose(place, turn, new Vector3(1, 1, 1));
}

function found<Value>(map: ReadonlyMap<string, Value>, name: string): Value {
  const value: Value | undefined = map.get(name);
  if (value === undefined) throw new Error(`Missing joint ${name}`);
  return value;
}

export function readSkeleton(document: Document): Skeleton {
  const nodes: Map<string, Node> = new Map<string, Node>();
  const joints: Joint[] = [];
  const visit = (node: Node, parent: string | null, helper: string | null): void => {
    const name: string = node.getName();
    const bone: boolean = name.startsWith('DEF-');
    if (bone) {
      if (helper !== null) throw new Error(`${name} hangs from ${helper}, which is not a bone of the body`);
      nodes.set(name, node);
      joints.push({ name, parent, place: new Vector3(...node.getTranslation()) });
    }
    for (const child of node.listChildren()) visit(child, bone ? name : parent, bone || parent === null ? null : name);
  };
  for (const scene of document.getRoot().listScenes()) for (const node of scene.listChildren()) visit(node, null, null);
  return { joints, nodes };
}

export function clipNamed(document: Document, name: string): Animation {
  const clip: Animation | undefined = document.getRoot().listAnimations().find((entry: Animation): boolean => entry.getName() === name);
  if (clip === undefined) throw new Error(`Missing clip ${name}`);
  return clip;
}

interface Between {
  readonly from: number[];
  readonly to: number[];
  readonly share: number;
}

function keysAround(channel: AnimationChannel, at: number): Between {
  const input: Accessor | null = channel.getSampler()?.getInput() ?? null;
  const output: Accessor | null = channel.getSampler()?.getOutput() ?? null;
  if (input === null || output === null) throw new Error('Empty clip channel');
  const time = (key: number): number => input.getScalar(key);
  const last: number = input.getCount() - 1;
  let key: number = 0;
  while (key < last && time(key + 1) <= at) key += 1;
  const next: number = Math.min(last, key + 1);
  const span: number = time(next) - time(key);
  return { from: output.getElement(key, []), to: output.getElement(next, []), share: span > 0 ? Math.min(1, Math.max(0, (at - time(key)) / span)) : 0 };
}

export function clipLocals(document: Document, skeleton: Skeleton, name: string, at: number = 0): Locals {
  const clip: Animation = clipNamed(document, name);
  const locals: Map<string, Local> = new Map<string, Local>([...skeleton.nodes].map(([joint, node]: [string, Node]): [string, Local] => [joint, { place: new Vector3(...node.getTranslation()), turn: new Quaternion(...node.getRotation()) }]));
  for (const channel of clip.listChannels()) {
    const local: Local | undefined = locals.get(channel.getTargetNode()?.getName() ?? '');
    if (local === undefined) continue;
    const { from, to, share } = keysAround(channel, at);
    if (channel.getTargetPath() === 'rotation') local.turn.fromArray(from).slerp(new Quaternion().fromArray(to), share);
    else if (channel.getTargetPath() === 'translation') local.place.fromArray(from).lerp(new Vector3().fromArray(to), share);
  }
  return locals;
}

export function worldsOf(skeleton: Skeleton, locals: Locals): Worlds {
  const worlds: Worlds = new Map<string, Matrix4>();
  for (const joint of skeleton.joints) {
    const local: Local = found(locals, joint.name);
    const own: Matrix4 = posed(local.turn, local.place);
    worlds.set(joint.name, joint.parent === null ? own : found(worlds, joint.parent).clone().multiply(own));
  }
  return worlds;
}

export function localsOf(skeleton: Skeleton, worlds: ReadonlyMap<string, Matrix4>): Locals {
  return new Map<string, Local>(skeleton.joints.map((joint: Joint): [string, Local] => {
    const world: Matrix4 = found(worlds, joint.name);
    const own: Matrix4 = joint.parent === null ? world.clone() : found(worlds, joint.parent).clone().invert().multiply(world);
    return [joint.name, { place: placeOf(own), turn: turnOf(own).normalize() }];
  }));
}

function turned({ roll, yaw, pitch }: Turns, share: number = 1): Quaternion {
  return new Quaternion().setFromAxisAngle(UP, yaw * share)
    .multiply(new Quaternion().setFromAxisAngle(AHEAD, roll * share))
    .multiply(new Quaternion().setFromAxisAngle(RIGHT, pitch * share));
}

function about(pivot: Vector3, turn: Quaternion, move: Vector3 = new Vector3()): Matrix4 {
  return posed(turn, pivot.clone().add(move)).multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

function framed(hinge: Vector3, along: Vector3): Quaternion {
  const across: Vector3 = hinge.clone().addScaledVector(along, -hinge.dot(along)).normalize();
  return turnOf(new Matrix4().makeBasis(across, along, across.clone().cross(along)));
}

export interface Bend {
  readonly middle: Vector3;
  readonly end: Vector3;
  readonly hinge: Vector3;
}

export function bend(from: Vector3, to: Vector3, first: number, second: number, pole: Vector3, longest: number): Bend {
  const reach: Vector3 = to.clone().sub(from);
  const length: number = Math.min(reach.length(), (first + second) * longest);
  const along: Vector3 = reach.normalize();
  const side: Vector3 = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
  const near: number = (first * first - second * second + length * length) / (2 * length);
  const out: number = Math.sqrt(Math.max(0, first * first - near * near));
  return {
    middle: from.clone().addScaledVector(along, near).addScaledVector(side, out),
    end: from.clone().addScaledVector(along, length),
    hinge: side.clone().cross(along).normalize(),
  };
}

export function handTurn(side: Side, fingers: Vector3, palm: Vector3): Quaternion {
  const along: Vector3 = fingers.clone().normalize();
  return framed(palm.clone().multiplyScalar(side === 'L' ? 1 : -1), along);
}

function twistAbout(axis: Vector3, from: Vector3, to: Vector3): number {
  const flatFrom: Vector3 = from.clone().addScaledVector(axis, -from.dot(axis)).normalize();
  const flatTo: Vector3 = to.clone().addScaledVector(axis, -to.dot(axis)).normalize();
  return Math.atan2(flatFrom.clone().cross(flatTo).dot(axis), flatFrom.dot(flatTo));
}

interface Movers {
  readonly hips: Matrix4;
  readonly chest: Matrix4;
  readonly head: Matrix4;
}

function between(first: Matrix4, second: Matrix4, share: number, point: Vector3): Matrix4 {
  const turn: Quaternion = turnOf(first).slerp(turnOf(second), share);
  const place: Vector3 = point.clone().applyMatrix4(first).lerp(point.clone().applyMatrix4(second), share);
  return about(point, turn, place.sub(point));
}

function poseTrunk(base: BodyBase, pose: BodyPose, out: Worlds): Movers {
  const hipsAt: Vector3 = placeOf(found(base.worlds, 'DEF-spine'));
  const hips: Matrix4 = about(hipsAt, turned(pose.hips), pose.shift);
  out.set('DEF-spine', hips.clone().multiply(found(base.worlds, 'DEF-spine')));
  let mover: Matrix4 = hips.clone();
  const climb = (names: readonly string[], turns: Turns): void => {
    for (const name of names) {
      const pivot: Vector3 = placeOf(found(base.worlds, name)).applyMatrix4(mover);
      mover = about(pivot, turned(turns, 1 / names.length)).multiply(mover);
      out.set(name, mover.clone().multiply(found(base.worlds, name)));
    }
  };
  climb(RIG.spine, { ...pose.chest, pitch: pose.chest.pitch - pose.breath * RIG.breathPitch });
  const chest: Matrix4 = mover.clone();
  climb(RIG.neck, { ...pose.head, pitch: pose.head.pitch + pose.breath * RIG.breathPitch });
  return { hips, chest, head: mover };
}

function poseHair(base: BodyBase, pose: BodyPose, movers: Movers, out: Worlds): void {
  for (const { name, parent } of base.skeleton.joints) {
    if (!name.startsWith('DEF-hair')) continue;
    const world: Matrix4 = found(base.worlds, name);
    if (parent !== null) {
      out.set(name, found(out, parent).clone().multiply(posed(found(base.locals, name).turn, found(base.locals, name).place)));
      continue;
    }
    const strand: RegExpExecArray | null = /strand\.([abc])\.(\d+)$/.exec(name);
    const depth: number = strand === null ? 0 : Number(strand[2]) - 1;
    const mover: Matrix4 = between(movers.chest, movers.head, RIG.hairHeadShare[depth] ?? 1, placeOf(world));
    if (strand?.[1] === 'a' && pose.sweep !== 0) {
      const root: Vector3 = placeOf(found(base.worlds, 'DEF-hair_strand.a.001')).applyMatrix4(movers.head);
      const share: number = pose.sweep * (depth / 5);
      const swing: Quaternion = new Quaternion().setFromAxisAngle(AHEAD, share * RIG.sweepOut).multiply(new Quaternion().setFromAxisAngle(RIGHT, share * RIG.sweepBack));
      mover.premultiply(about(root, swing));
    }
    out.set(name, mover.multiply(world));
  }
}

function plantLeg(base: BodyBase, step: Step, side: Side, hip: Vector3, out: Worlds): number {
  const named = (part: string): Matrix4 => found(base.worlds, `DEF-${part}.${side}`);
  const upper: number = placeOf(named('shin')).distanceTo(placeOf(named('thigh')));
  const lower: number = placeOf(named('foot')).distanceTo(placeOf(named('shin')));
  const heading: Quaternion = new Quaternion().setFromAxisAngle(UP, step.turn);
  const toeAt: Vector3 = placeOf(named('toe')).sub(placeOf(named('foot'))).applyQuaternion(heading).add(step.at);
  const pole: Vector3 = AHEAD.clone().applyAxisAngle(UP, step.turn * RIG.kneeFollow + step.knee);
  return placeLeg(side, { hip, ankle: step.at, toeAt, pole, upper, lower, foot: heading.clone().multiply(turnOf(named('foot'))), toe: heading.clone().multiply(turnOf(named('toe'))) }, out);
}

export function plantedOn(base: BodyBase, locals: Locals, lift: number, feet: Readonly<Record<Side, Step>>): Posed {
  const raised: Locals = new Map<string, Local>(base.skeleton.joints.map(({ name, parent }: Joint): [string, Local] => {
    const { place, turn } = found(locals, name);
    return [name, { place: parent === null ? place.clone().addScaledVector(UP, lift) : place, turn }];
  }));
  const out: Worlds = worldsOf(base.skeleton, raised);
  const reaches: readonly number[] = SIDES.map((side: Side): number => plantLeg(base, feet[side], side, placeOf(found(out, `DEF-thigh.${side}`)), out));
  return { worlds: out, reach: Math.max(...reaches) };
}

interface Leg {
  readonly hip: Vector3;
  readonly ankle: Vector3;
  readonly toeAt: Vector3;
  readonly pole: Vector3;
  readonly upper: number;
  readonly lower: number;
  readonly foot: Quaternion;
  readonly toe: Quaternion;
}

function placeLeg(side: Side, { hip, ankle, toeAt, pole, upper, lower, foot, toe }: Leg, out: Worlds): number {
  const leg: Bend = bend(hip, ankle, upper, lower, pole, 1);
  const thigh: Quaternion = framed(leg.hinge, leg.middle.clone().sub(hip).normalize());
  const shin: Quaternion = framed(leg.hinge, leg.end.clone().sub(leg.middle).normalize());
  out.set(`DEF-thigh.${side}`, posed(thigh, hip));
  out.set(`DEF-thigh.${side}.001`, posed(thigh, hip.clone().lerp(leg.middle, 0.5)));
  out.set(`DEF-shin.${side}`, posed(shin, leg.middle));
  out.set(`DEF-shin.${side}.001`, posed(shin, leg.middle.clone().lerp(leg.end, 0.5)));
  out.set(`DEF-foot.${side}`, posed(foot, leg.end));
  out.set(`DEF-toe.${side}`, posed(toe, toeAt.clone().add(leg.end).sub(ankle)));
  return hip.distanceTo(ankle) / (upper + lower);
}

export interface Stride {
  readonly body: number;
  readonly sway: Vector3;
  readonly feet: Readonly<Record<Side, { readonly share: number; readonly lift: number }>>;
}

function kneePole(worlds: ReadonlyMap<string, Matrix4>, side: Side): Vector3 {
  const hip: Vector3 = placeOf(found(worlds, `DEF-thigh.${side}`));
  const along: Vector3 = placeOf(found(worlds, `DEF-foot.${side}`)).sub(hip).normalize();
  const knee: Vector3 = placeOf(found(worlds, `DEF-shin.${side}`)).sub(hip);
  return knee.addScaledVector(along, -knee.dot(along)).normalize();
}

export function strideBetween(skeleton: Skeleton, from: Locals, to: Locals, stride: Stride): Posed {
  const mixed: Locals = new Map<string, Local>(skeleton.joints.map(({ name, parent }: Joint): [string, Local] => {
    const first: Local = found(from, name);
    const last: Local = found(to, name);
    const place: Vector3 = first.place.clone().lerp(last.place, stride.body);
    return [name, { place: parent === null ? place.add(stride.sway) : place, turn: first.turn.clone().slerp(last.turn, stride.body) }];
  }));
  const out: Worlds = worldsOf(skeleton, mixed);
  const begin: Worlds = worldsOf(skeleton, from);
  const end: Worlds = worldsOf(skeleton, to);
  let reach: number = 0;
  for (const side of SIDES) {
    const { share, lift } = stride.feet[side];
    const at = (part: string): Vector3 => placeOf(found(begin, `DEF-${part}.${side}`)).lerp(placeOf(found(end, `DEF-${part}.${side}`)), share).addScaledVector(UP, lift);
    const turn = (part: string): Quaternion => turnOf(found(begin, `DEF-${part}.${side}`)).slerp(turnOf(found(end, `DEF-${part}.${side}`)), share);
    const length = (first: string, second: string): number => placeOf(found(end, `DEF-${first}.${side}`)).distanceTo(placeOf(found(end, `DEF-${second}.${side}`)));
    const pole: Vector3 = kneePole(begin, side).lerp(kneePole(end, side), share).normalize();
    reach = Math.max(reach, placeLeg(side, { hip: placeOf(found(out, `DEF-thigh.${side}`)), ankle: at('foot'), toeAt: at('toe'), pole, upper: length('thigh', 'shin'), lower: length('shin', 'foot'), foot: turn('foot'), toe: turn('toe') }, out));
  }
  return { worlds: out, reach };
}

function poseShoulder(base: BodyBase, pose: BodyPose, side: Side, chest: Matrix4, out: Worlds): Matrix4 {
  const name: string = `DEF-shoulder.${side}`;
  const pivot: Vector3 = placeOf(found(base.worlds, name)).applyMatrix4(chest);
  const lifting: Vector3 = AHEAD.clone().applyQuaternion(turnOf(chest));
  const raise: Quaternion = new Quaternion().setFromAxisAngle(lifting, pose.shoulders[side] * (side === 'L' ? 1 : -1));
  const mover: Matrix4 = about(pivot, raise, new Vector3(0, pose.breath * RIG.breathLift, 0)).multiply(chest);
  out.set(name, mover.clone().multiply(found(base.worlds, name)));
  return mover;
}

function poseArm(base: BodyBase, hold: Hold, side: Side, shoulder: Matrix4, movers: Movers, out: Worlds): void {
  const named = (part: string): Matrix4 => found(base.worlds, `DEF-${part}.${side}`);
  const carried: Matrix4 = between(movers.chest, movers.hips, hold.onHips, hold.at);
  const facing: Quaternion = turnOf(carried);
  const from: Vector3 = placeOf(named('upper_arm')).applyMatrix4(shoulder);
  const upper: number = placeOf(named('forearm')).distanceTo(placeOf(named('upper_arm')));
  const lower: number = placeOf(named('hand')).distanceTo(placeOf(named('forearm')));
  const arm: Bend = bend(from, hold.at.clone().applyMatrix4(carried), upper, lower, hold.elbow.clone().applyQuaternion(turnOf(movers.chest)), RIG.armReach);
  const down: Vector3 = arm.middle.clone().sub(from).normalize();
  const on: Vector3 = arm.end.clone().sub(arm.middle).normalize();
  const hanging: Quaternion = turnOf(shoulder).multiply(turnOf(named('upper_arm')));
  const swung: Quaternion = new Quaternion().setFromUnitVectors(UP.clone().applyQuaternion(hanging), down).multiply(hanging);
  const upperTwist: number = twistAbout(down, RIGHT.clone().applyQuaternion(swung), arm.hinge);
  const upperTurn: Quaternion = new Quaternion().setFromAxisAngle(down, upperTwist * RIG.upperTwist).multiply(swung);
  const forearm: Quaternion = framed(arm.hinge, on);
  const hand: Quaternion = facing.clone().multiply(handTurn(side, hold.fingers, hold.palm));
  const wrist: number = twistAbout(on, arm.hinge, RIGHT.clone().applyQuaternion(hand));
  out.set(`DEF-upper_arm.${side}`, posed(upperTurn, from));
  out.set(`DEF-upper_arm.${side}.001`, posed(framed(arm.hinge, down), from.clone().lerp(arm.middle, 0.5)));
  out.set(`DEF-forearm.${side}`, posed(forearm, arm.middle));
  out.set(`DEF-forearm.${side}.001`, posed(new Quaternion().setFromAxisAngle(on, wrist * RIG.forearmTwist).multiply(forearm), arm.middle.clone().lerp(arm.end, 0.5)));
  out.set(`DEF-hand.${side}`, posed(hand, arm.end));
}

function carryArm(base: BodyBase, side: Side, shoulder: Matrix4, out: Worlds): void {
  for (const part of ['upper_arm', 'upper_arm.001', 'forearm', 'forearm.001', 'hand']) {
    const [stem, half] = part.split('.');
    const name: string = `DEF-${stem ?? part}.${side}${half === undefined ? '' : `.${half}`}`;
    out.set(name, shoulder.clone().multiply(found(base.worlds, name)));
  }
}

function poseFingers(base: BodyBase, side: Side, out: Worlds): void {
  for (const { name, parent } of base.skeleton.joints) {
    if (!FINGER.test(name) || !name.endsWith(`.${side}`) || parent === null) continue;
    const finger: Local = found(base.fingers[side], name);
    out.set(name, found(out, parent).clone().multiply(posed(finger.turn, finger.place)));
  }
}

function moverFor(name: string, movers: Movers): Matrix4 {
  if (name.startsWith('DEF-breast')) return movers.chest;
  if (name.startsWith('DEF-pelvis') || name.startsWith('DEF-skirt')) return movers.hips;
  return movers.chest;
}

export interface Posed {
  readonly worlds: Worlds;
  readonly reach: number;
}

export function poseBody(base: BodyBase, pose: BodyPose): Posed {
  const out: Worlds = new Map<string, Matrix4>();
  const movers: Movers = poseTrunk(base, pose, out);
  poseHair(base, pose, movers, out);
  let reach: number = 0;
  for (const side of SIDES) {
    reach = Math.max(reach, plantLeg(base, pose.feet[side], side, placeOf(found(base.worlds, `DEF-thigh.${side}`)).applyMatrix4(movers.hips), out));
    const shoulder: Matrix4 = poseShoulder(base, pose, side, movers.chest, out);
    const hold: Hold | null = pose.hands[side];
    if (hold === null) carryArm(base, side, shoulder, out);
    else poseArm(base, hold, side, shoulder, movers, out);
    poseFingers(base, side, out);
  }
  for (const { name, parent } of base.skeleton.joints) {
    if (out.has(name)) continue;
    const own: Matrix4 = found(base.worlds, name);
    out.set(name, parent === null ? moverFor(name, movers).clone().multiply(own) : found(out, parent).clone().multiply(posed(found(base.locals, name).turn, found(base.locals, name).place)));
  }
  return { worlds: out, reach };
}
