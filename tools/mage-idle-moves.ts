import { Vector3 } from 'three';
import type { BodyPose, Hold, Side, Step, Stride } from './mage-idle-rig.ts';

const CHANNELS = [
  'hipX', 'hipY', 'hipZ', 'hipRoll', 'hipYaw', 'hipPitch',
  'chestRoll', 'chestYaw', 'chestPitch',
  'headRoll', 'headYaw', 'headPitch',
  'shoulderL', 'shoulderR', 'sweep',
  'footLX', 'footLY', 'footLZ', 'footLTurn', 'kneeL',
  'footRX', 'footRY', 'footRZ', 'footRTurn', 'kneeR',
  'handLX', 'handLY', 'handLZ', 'fingersLX', 'fingersLY', 'fingersLZ', 'palmLX', 'palmLY', 'palmLZ', 'elbowLX', 'elbowLY', 'elbowLZ', 'onHipsL',
  'handRX', 'handRY', 'handRZ', 'fingersRX', 'fingersRY', 'fingersRZ', 'palmRX', 'palmRY', 'palmRZ', 'elbowRX', 'elbowRY', 'elbowRZ', 'onHipsR',
] as const;

export type Channel = (typeof CHANNELS)[number];
export type Pose = Readonly<Record<Channel, number>>;
export type Change = Readonly<Partial<Pose>>;
type Triple = readonly [number, number, number];

export interface Key {
  readonly at: number;
  readonly to: Change;
}

export type Carry = 'weapon' | 'bare' | 'crossbow';

export interface Move {
  readonly name: string;
  readonly carry: Carry;
  readonly seconds: number;
  readonly loops: boolean;
  readonly keys: readonly Key[];
}

export const IDLE = {
  loopSeconds: 10,
  breaths: 3,
  lagHead: 0.07,
  lagChest: 0.03,
  leadHips: 0.05,
} as const;

function hand(side: Side, at: Triple, fingers: Triple, palm: Triple, elbow: Triple, onHips: number): Change {
  return side === 'L'
    ? { handLX: at[0], handLY: at[1], handLZ: at[2], fingersLX: fingers[0], fingersLY: fingers[1], fingersLZ: fingers[2], palmLX: palm[0], palmLY: palm[1], palmLZ: palm[2], elbowLX: elbow[0], elbowLY: elbow[1], elbowLZ: elbow[2], onHipsL: onHips }
    : { handRX: at[0], handRY: at[1], handRZ: at[2], fingersRX: fingers[0], fingersRY: fingers[1], fingersRZ: fingers[2], palmRX: palm[0], palmRY: palm[1], palmRZ: palm[2], elbowRX: elbow[0], elbowRY: elbow[1], elbowRZ: elbow[2], onHipsR: onHips };
}

const LEFT_DOWN: Change = hand('L', [0.215, 0.79, 0.035], [0.12, -0.95, 0.28], [-0.95, -0.08, 0.2], [0.35, 0, -1], 0);
const RIGHT_DOWN: Change = hand('R', [-0.215, 0.79, 0.02], [-0.12, -0.95, 0.24], [0.95, -0.08, 0.2], [-0.35, 0, -1], 0);
const LEFT_SOFT: Change = hand('L', [0.225, 0.8, 0.05], [0.42, -0.8, 0.42], [-0.8, -0.55, -0.05], [0.45, 0, -1], 0);
const RIGHT_SOFT: Change = hand('R', [-0.225, 0.8, 0.045], [-0.42, -0.8, 0.42], [0.8, -0.55, -0.05], [-0.45, 0, -1], 0);
const RIGHT_CARRY: Change = hand('R', [-0.255, 0.83, -0.02], [-0.02, -0.86, -0.51], [0.88, -0.22, 0.37], [-0.6, 0, -1], 0);

const FLOOR: number = 0.0535;

const EASE: Pose = {
  hipX: 0.004, hipY: 0.012, hipZ: 0, hipRoll: 0.07, hipYaw: 0.17, hipPitch: 0.05,
  chestRoll: -0.12, chestYaw: -0.08, chestPitch: -0.09,
  headRoll: 0.12, headYaw: 0.1, headPitch: 0.02,
  shoulderL: 0, shoulderR: 0, sweep: 0,
  footLX: 0.05, footLY: FLOOR, footLZ: -0.026, footLTurn: 0.03, kneeL: -0.2,
  footRX: -0.047, footRY: FLOOR, footRZ: 0.004, footRTurn: -0.02, kneeR: 0.34,
  handLX: 0, handLY: 0, handLZ: 0, fingersLX: 0, fingersLY: 0, fingersLZ: 0, palmLX: 0, palmLY: 0, palmLZ: 0, elbowLX: 0, elbowLY: 0, elbowLZ: 0, onHipsL: 0,
  handRX: 0, handRY: 0, handRZ: 0, fingersRX: 0, fingersRY: 0, fingersRZ: 0, palmRX: 0, palmRY: 0, palmRZ: 0, elbowRX: 0, elbowRY: 0, elbowRZ: 0, onHipsR: 0,
  ...LEFT_DOWN,
};

export const STANCES: Readonly<Record<Carry, Pose>> = {
  weapon: { ...EASE, ...RIGHT_CARRY },
  bare: { ...EASE, ...LEFT_SOFT, ...RIGHT_SOFT },
  crossbow: { ...EASE, ...RIGHT_DOWN, hipX: 0.018, hipY: 0.026 },
};

export interface Stand {
  readonly name: string;
  readonly hips: number;
}

export const STANDS: readonly Stand[] = [
  { name: 'mage_stand', hips: 0.786 },
  { name: 'mage_stand_bare', hips: 0.786 },
  { name: 'mage_crossbow_stand', hips: 0.786 },
];

export const READY: Readonly<Record<Side, Step>> = {
  L: { at: new Vector3(0.068, FLOOR, 0.004), turn: 0.06, knee: -0.1 },
  R: { at: new Vector3(-0.078, FLOOR, -0.062), turn: -0.2, knee: 0.12 },
};

const LEFT_ON_HIP: Change = hand('L', [0.168, 0.9, 0.035], [-0.3, -0.62, 0.72], [-0.86, -0.42, -0.28], [1, 0, -0.45], 1);
const HAIR_LIFT: Change = hand('L', [0.2, 0.98, 0.2], [-0.1, 0.35, 0.93], [-0.95, 0.15, -0.1], [0.45, -0.6, -0.75], 0);
const HAIR_REACH: Change = hand('L', [0.145, 1.25, 0.14], [-0.28, 0.92, -0.1], [-0.75, -0.2, -0.6], [0.6, -0.9, 0.15], 0);
const HAIR_UNDER: Change = hand('L', [0.112, 1.275, 0.055], [-0.25, 0.5, -0.83], [-0.75, 0.35, 0.5], [0.95, -0.45, 0.3], 0);
const HAIR_SWEEP: Change = hand('L', [0.195, 1.255, -0.085], [0.25, 0.2, -0.94], [-0.3, 0.9, 0.28], [1, -0.2, 0], 0);
const HAIR_AWAY: Change = hand('L', [0.34, 1.14, 0.0], [0.72, -0.35, -0.45], [-0.35, 0.72, 0.55], [0.55, -0.4, -0.8], 0);

const HAIR_KEYS: readonly Key[] = [
  { at: 0.38, to: { ...HAIR_LIFT, headRoll: 0.1, headPitch: 0.05 } },
  { at: 0.75, to: { ...HAIR_REACH, headRoll: 0.16, headYaw: 0.02, headPitch: 0.09, shoulderL: 0.12, chestRoll: -0.09 } },
  { at: 1.1, to: { ...HAIR_UNDER, headRoll: 0.24, headYaw: -0.12, headPitch: 0.06, shoulderL: 0.22, sweep: 0.12 } },
  { at: 1.55, to: { ...HAIR_SWEEP, headRoll: -0.02, headYaw: -0.34, headPitch: -0.12, shoulderL: 0.2, sweep: 0.85, chestYaw: -0.14, chestPitch: -0.13, hipX: 0.01, hipRoll: 0.085 } },
  { at: 1.95, to: { ...HAIR_AWAY, headRoll: -0.05, headYaw: -0.2, headPitch: -0.1, shoulderL: 0.04, sweep: 0.35 } },
  { at: 2.5, to: { sweep: 0, headYaw: 0.16, headRoll: 0.08, headPitch: -0.02 } },
];

const HIP_KEYS: readonly Key[] = [
  { at: 0.4, to: { ...hand('L', [0.25, 0.86, 0.11], [0.05, -0.9, 0.5], [-0.95, -0.2, 0.05], [0.8, 0, -0.8], 0.5), hipX: 0.002, hipRoll: 0.055 } },
  { at: 0.85, to: { ...LEFT_ON_HIP, shoulderL: 0.05, hipX: 0.012, hipRoll: 0.1, chestRoll: -0.17, headRoll: -0.06, headYaw: 0.14, headPitch: -0.03 } },
  { at: 2.2, to: { headYaw: -0.22, headRoll: -0.1, headPitch: 0 } },
  { at: 3.3, to: { ...LEFT_ON_HIP, shoulderL: 0.05, hipX: 0.012, hipRoll: 0.1, chestRoll: -0.17, headYaw: 0.2, headRoll: 0.03, headPitch: -0.03 } },
];

const LOOK_KEYS: readonly Key[] = [
  { at: 0.35, to: { onHipsR: 0.5, headYaw: 0.3, headPitch: 0.03 } },
  { at: 0.95, to: { onHipsR: 1, headYaw: 0.8, headRoll: 0.05, headPitch: 0.03, chestYaw: 0.3, chestRoll: -0.1, hipYaw: 0.25, hipRoll: 0.055 } },
  { at: 2, to: { onHipsR: 1, headYaw: 0.87, headRoll: 0.08, headPitch: -0.02, chestYaw: 0.33, hipYaw: 0.26, hipRoll: 0.055, chestRoll: -0.1 } },
  { at: 2.7, to: { headYaw: 0.1, headRoll: 0, headPitch: 0.05, chestYaw: -0.06, hipYaw: 0.17 } },
];

const BLADE_KEYS: readonly Key[] = [
  { at: 0.55, to: { ...hand('R', [-0.25, 1.0, 0.2], [0.2, -0.05, 0.97], [0.97, 0.15, -0.2], [-0.6, -0.6, -0.6], 0), headYaw: -0.1, headPitch: 0.08, shoulderR: 0.04 } },
  { at: 1.05, to: { ...hand('R', [-0.21, 1.07, 0.26], [0.5, 0.05, 0.86], [0.82, 0.3, -0.48], [-0.75, -0.7, -0.1], 0), headYaw: -0.26, headPitch: -0.03, headRoll: 0.08, chestYaw: 0.06, shoulderR: 0.06 } },
  { at: 1.9, to: { ...hand('R', [-0.2, 1.09, 0.26], [0.72, 0.1, 0.68], [0.62, 0.36, -0.7], [-0.75, -0.7, -0.1], 0), headYaw: -0.24, headPitch: -0.12, headRoll: -0.04, chestYaw: 0.06, shoulderR: 0.06 } },
  { at: 2.3, to: { ...hand('R', [-0.24, 1.08, 0.2], [-0.1, 0.3, 0.95], [0.98, 0.1, 0.1], [-0.8, -0.6, -0.3], 0), headYaw: 0.05, headPitch: 0, chestYaw: -0.1 } },
  { at: 2.55, to: { ...hand('R', [-0.33, 0.88, 0.02], [-0.35, -0.8, -0.35], [0.9, -0.35, 0.1], [-0.6, 0, -1], 0), chestYaw: -0.14, headYaw: 0.14 } },
];

const RAISE_KEYS: readonly Key[] = [
  { at: 0.6, to: { headPitch: 0.22, headYaw: -0.12, headRoll: 0.05, chestPitch: -0.04 } },
  { at: 1.7, to: { headPitch: 0.25, headYaw: -0.2, headRoll: -0.04, chestPitch: -0.04, hipX: 0.012 } },
  { at: 2.4, to: { headPitch: -0.04, headYaw: 0.24, headRoll: 0.03, chestPitch: -0.1, hipX: 0.022 } },
];

function moment(name: string, carry: Carry, seconds: number, keys: readonly Key[]): Move {
  return { name, carry, seconds, loops: false, keys: [{ at: 0, to: STANCES[carry] }, ...keys, { at: seconds, to: STANCES[carry] }] };
}

function rest(name: string, carry: Carry): Move {
  const stance: Pose = STANCES[carry];
  const sway = (at: number, across: number, glance: number, nod: number): Key => ({ at, to: { hipX: stance.hipX + across * 0.007, hipRoll: stance.hipRoll + across * 0.016, chestRoll: stance.chestRoll - across * 0.024, headYaw: stance.headYaw + glance, headPitch: stance.headPitch + nod, headRoll: stance.headRoll - across * 0.03 } });
  return { name, carry, seconds: IDLE.loopSeconds, loops: true, keys: [{ at: 0, to: stance }, sway(2.3, 0.7, 0.04, 0.01), sway(3.9, 0.9, -0.3, -0.01), sway(5.6, -0.5, -0.33, 0.02), sway(7.2, -1, 0.1, -0.01), sway(8.6, -0.5, 0.14, 0), { at: IDLE.loopSeconds, to: stance }] };
}

export const MOVES: readonly Move[] = [
  rest('mage_ease', 'weapon'),
  rest('mage_ease_bare', 'bare'),
  rest('mage_ease_crossbow', 'crossbow'),
  moment('mage_idle_hair', 'weapon', 3.4, HAIR_KEYS),
  moment('mage_idle_hip', 'weapon', 4.4, HIP_KEYS),
  moment('mage_idle_look', 'weapon', 3.5, LOOK_KEYS),
  moment('mage_idle_blade', 'weapon', 3.4, BLADE_KEYS),
  moment('mage_idle_hair_bare', 'bare', 3.4, HAIR_KEYS),
  moment('mage_idle_hip_bare', 'bare', 4.4, HIP_KEYS),
  moment('mage_idle_look_bare', 'bare', 3.5, LOOK_KEYS),
  moment('mage_idle_look_crossbow', 'crossbow', 3.5, LOOK_KEYS),
  moment('mage_idle_check_crossbow', 'crossbow', 3.4, RAISE_KEYS),
];

export interface Settle {
  readonly name: string;
  readonly from: string;
  readonly carry: Carry;
}

export const SETTLES: readonly Settle[] = [
  { name: 'mage_settle', from: 'mage_stand', carry: 'weapon' },
  { name: 'mage_settle_bare', from: 'mage_stand_bare', carry: 'bare' },
  { name: 'mage_settle_crossbow', from: 'mage_crossbow_stand', carry: 'crossbow' },
];

export const SETTLE = {
  seconds: 1.2,
  body: [0.12, 1.12],
  left: [0.08, 0.44],
  right: [0.4, 0.92],
  liftLeft: 0.012,
  liftRight: 0.018,
  sway: 0.012,
} as const;

function eased(at: number, [from, to]: readonly [number, number]): number {
  const share: number = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * share * (share * (share * 6 - 15) + 10);
}

function arc(at: number, [from, to]: readonly [number, number]): number {
  const share: number = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return Math.sin(Math.PI * share) ** 2;
}

export function settleStride(at: number): Stride {
  return {
    body: eased(at, SETTLE.body),
    sway: new Vector3(-SETTLE.sway * arc(at, SETTLE.left), 0, 0),
    feet: {
      L: { share: eased(at, SETTLE.left), lift: SETTLE.liftLeft * arc(at, SETTLE.left) },
      R: { share: eased(at, SETTLE.right), lift: SETTLE.liftRight * arc(at, SETTLE.right) },
    },
  };
}

interface Point {
  readonly at: number;
  readonly value: number;
}

function slopes(points: readonly Point[]): readonly number[] {
  return points.map((point: Point, index: number): number => {
    const before: Point | undefined = points[index - 1];
    const after: Point | undefined = points[index + 1];
    if (before === undefined || after === undefined) return 0;
    const into: number = (point.value - before.value) / (point.at - before.at);
    const outOf: number = (after.value - point.value) / (after.at - point.at);
    return into * outOf <= 0 ? 0 : (2 * into * outOf) / (into + outOf);
  });
}

export function curveAt(points: readonly Point[], at: number): number {
  const last: Point | undefined = points.at(-1);
  const first: Point | undefined = points[0];
  if (first === undefined || last === undefined) throw new Error('A curve needs a point');
  if (at <= first.at) return first.value;
  if (at >= last.at) return last.value;
  const next: number = points.findIndex((point: Point): boolean => point.at > at);
  const from: Point = points[next - 1] ?? first;
  const to: Point = points[next] ?? last;
  const steep: readonly number[] = slopes(points);
  const span: number = to.at - from.at;
  const share: number = (at - from.at) / span;
  const square: number = share * share;
  const cube: number = square * share;
  return (2 * cube - 3 * square + 1) * from.value + (cube - 2 * square + share) * span * (steep[next - 1] ?? 0) + (3 * square - 2 * cube) * to.value + (cube - square) * span * (steep[next] ?? 0);
}

function lagOf(channel: Channel): number {
  if (channel.startsWith('head') || channel === 'sweep') return IDLE.lagHead;
  if (channel.startsWith('chest')) return IDLE.lagChest;
  if (channel.startsWith('hip')) return -IDLE.leadHips;
  return 0;
}

export function poseAt(move: Move, at: number): Pose {
  const value = (channel: Channel): number => {
    const points: readonly Point[] = move.keys.flatMap((key: Key): Point[] => {
      const wanted: number | undefined = key.to[channel];
      if (wanted === undefined) return [];
      const fixed: boolean = key.at === 0 || key.at === move.seconds;
      return [{ at: fixed ? key.at : key.at + lagOf(channel), value: wanted }];
    });
    return curveAt(points, at);
  };
  const pose: Record<Channel, number> = { ...STANCES[move.carry] };
  for (const channel of CHANNELS) pose[channel] = value(channel);
  return pose;
}

function holdOf(pose: Pose, side: Side): Hold {
  const read = (part: 'hand' | 'fingers' | 'palm' | 'elbow'): Vector3 => new Vector3(pose[`${part}${side}X`], pose[`${part}${side}Y`], pose[`${part}${side}Z`]);
  return { at: read('hand'), fingers: read('fingers'), palm: read('palm'), elbow: read('elbow'), onHips: pose[`onHips${side}`] };
}

function stepOf(pose: Pose, side: Side): Step {
  return { at: new Vector3(pose[`foot${side}X`], pose[`foot${side}Y`], pose[`foot${side}Z`]), turn: pose[`foot${side}Turn`], knee: pose[`knee${side}`] };
}

export function bodyPose(move: Move, at: number): BodyPose {
  const pose: Pose = poseAt(move, at);
  const breaths: number = move.loops ? IDLE.breaths : Math.max(1, Math.round((move.seconds * IDLE.breaths) / IDLE.loopSeconds));
  return {
    shift: new Vector3(pose.hipX, pose.hipY, pose.hipZ),
    hips: { roll: pose.hipRoll, yaw: pose.hipYaw, pitch: pose.hipPitch },
    chest: { roll: pose.chestRoll, yaw: pose.chestYaw, pitch: pose.chestPitch },
    head: { roll: pose.headRoll, yaw: pose.headYaw, pitch: pose.headPitch },
    breath: Math.sin((2 * Math.PI * breaths * at) / move.seconds),
    sweep: pose.sweep,
    shoulders: { L: pose.shoulderL, R: pose.shoulderR },
    feet: { L: stepOf(pose, 'L'), R: stepOf(pose, 'R') },
    hands: move.carry === 'crossbow' ? { L: null, R: null } : { L: holdOf(pose, 'L'), R: holdOf(pose, 'R') },
  };
}
