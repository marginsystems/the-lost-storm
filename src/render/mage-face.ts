import type { Object3D } from 'three';
import { Mesh } from 'three';

type EyeShape = 'eyes_look_left' | 'eyes_look_right' | 'eyes_look_up' | 'eyes_look_down';
type MoodShape = 'mouth_smile_01' | 'mouth_smirk' | 'serious' | 'eyes_happy';
type FaceLook = Readonly<Partial<Record<MoodShape, number>>>;

interface HeldLook {
  readonly look: FaceLook;
  readonly seconds: number;
}

interface Glance {
  readonly across: number;
  readonly up: number;
  readonly seconds: number;
}

interface FaceTarget {
  readonly influences: number[];
  readonly index: number;
}

interface Eased {
  readonly targets: readonly FaceTarget[];
  readonly stiffness: number;
  readonly aim: (look: FaceLook, glance: Glance, wander: number) => number;
  value: number;
  velocity: number;
}

interface Cycle<Entry> {
  readonly entries: readonly [Entry, ...Entry[]];
  at: number;
  left: number;
}

export interface MageFace {
  step(dt: number, reduced: boolean, busy: boolean): void;
}

export const MAGE_FACE = {
  blinkEvery: [2.8, 4.6, 3.7, 5.3, 2.4],
  blinkClose: 0.072,
  blinkHold: 0.027,
  blinkOpen: 0.124,
  lidsClosed: 'close_eyes',
  moodStiffness: 70,
  eyeStiffness: 1500,
  substep: 1 / 120,
  longestStep: 0.1,
  focusSeconds: 2.6,
  focusWander: 0.3,
} as const;

export const REST_LOOKS: readonly [HeldLook, ...HeldLook[]] = [
  { look: { mouth_smile_01: 0.55, mouth_smirk: 0.15 }, seconds: 6.5 },
  { look: { mouth_smile_01: 0.4, mouth_smirk: 0.65 }, seconds: 3.6 },
  { look: { mouth_smile_01: 0.48 }, seconds: 5.2 },
  { look: { mouth_smile_01: 0.65, eyes_happy: 0.14 }, seconds: 3.8 },
];

export const FOCUS_LOOK: FaceLook = { serious: 0.55, mouth_smirk: 0.12 };

const AHEAD: Glance = { across: 0, up: 0, seconds: 2.7 };

export const GLANCES: readonly [Glance, ...Glance[]] = [
  AHEAD,
  { across: 0.32, up: 0.04, seconds: 0.9 },
  { across: 0, up: 0, seconds: 3.6 },
  { across: -0.26, up: -0.1, seconds: 1.2 },
  { across: -0.05, up: 0.02, seconds: 2.2 },
  { across: 0.14, up: -0.16, seconds: 0.7 },
  { across: 0, up: 0, seconds: 4.1 },
  { across: -0.34, up: 0.06, seconds: 0.8 },
];

const MOODS: readonly MoodShape[] = ['mouth_smile_01', 'mouth_smirk', 'serious', 'eyes_happy'];
const EYES: Readonly<Record<EyeShape, (glance: Glance) => number>> = {
  eyes_look_left: (glance: Glance): number => Math.max(0, glance.across),
  eyes_look_right: (glance: Glance): number => Math.max(0, -glance.across),
  eyes_look_up: (glance: Glance): number => Math.max(0, glance.up),
  eyes_look_down: (glance: Glance): number => Math.max(0, -glance.up),
};

function shapeTargets(model: Object3D, name: string): readonly FaceTarget[] {
  const found: FaceTarget[] = [];
  model.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const influences: number[] | undefined = node.morphTargetInfluences;
    const index: number | undefined = node.morphTargetDictionary?.[name];
    if (influences !== undefined && index !== undefined) found.push({ influences, index });
  });
  return found;
}

function write(targets: readonly FaceTarget[], value: number): void {
  for (const { influences, index } of targets) influences[index] = value;
}

function settle(face: Eased, target: number, dt: number): void {
  const damping: number = 2 * Math.sqrt(face.stiffness);
  let left: number = Math.min(dt, MAGE_FACE.longestStep);
  while (left > 0) {
    const step: number = Math.min(left, MAGE_FACE.substep);
    face.velocity += ((target - face.value) * face.stiffness - face.velocity * damping) * step;
    face.value += face.velocity * step;
    left -= step;
  }
  write(face.targets, Math.min(1, Math.max(0, face.value)));
}

function begin<Entry extends { readonly seconds: number }>(entries: readonly [Entry, ...Entry[]]): Cycle<Entry> {
  return { entries, at: 0, left: entries[0].seconds };
}

function current<Entry extends { readonly seconds: number }>(cycle: Cycle<Entry>): Entry {
  return cycle.entries[cycle.at] ?? cycle.entries[0];
}

function pass<Entry extends { readonly seconds: number }>(cycle: Cycle<Entry>, dt: number): void {
  cycle.left -= dt;
  if (cycle.left > 0) return;
  cycle.at = (cycle.at + 1) % cycle.entries.length;
  cycle.left = current(cycle).seconds;
}

function lidAmount(elapsed: number): number {
  const opening: number = MAGE_FACE.blinkClose + MAGE_FACE.blinkHold;
  const phase: number = Math.max(0, Math.min(1, elapsed / MAGE_FACE.blinkClose, 1 - (elapsed - opening) / MAGE_FACE.blinkOpen));
  return phase * phase * (3 - 2 * phase);
}

function easedFaces(model: Object3D): readonly Eased[] {
  const moods: readonly Eased[] = MOODS.map((shape: MoodShape): Eased => ({
    targets: shapeTargets(model, shape),
    stiffness: MAGE_FACE.moodStiffness,
    aim: (look: FaceLook): number => look[shape] ?? 0,
    value: 0,
    velocity: 0,
  }));
  const eyes: readonly Eased[] = Object.entries(EYES).map(([shape, amount]: [string, (glance: Glance) => number]): Eased => ({
    targets: shapeTargets(model, shape),
    stiffness: MAGE_FACE.eyeStiffness,
    aim: (_look: FaceLook, glance: Glance, wander: number): number => amount(glance) * wander,
    value: 0,
    velocity: 0,
  }));
  return [...moods, ...eyes].filter((face: Eased): boolean => face.targets.length > 0);
}

export function createMageFace(model: Object3D): MageFace {
  const lids: readonly FaceTarget[] = shapeTargets(model, MAGE_FACE.lidsClosed);
  const faces: readonly Eased[] = easedFaces(model);
  const resting: Cycle<HeldLook> = begin(REST_LOOKS);
  const glancing: Cycle<Glance> = begin(GLANCES);
  let interval: number = 0;
  let elapsed: number = -MAGE_FACE.blinkEvery[0];
  let focusLeft: number = 0;
  let shown: boolean = false;
  const blink = (dt: number): number => {
    elapsed += dt;
    if (elapsed >= MAGE_FACE.blinkClose + MAGE_FACE.blinkHold + MAGE_FACE.blinkOpen) {
      interval = (interval + 1) % MAGE_FACE.blinkEvery.length;
      elapsed = -(MAGE_FACE.blinkEvery[interval] ?? MAGE_FACE.blinkEvery[0]);
    }
    return lidAmount(elapsed);
  };
  return {
    step(dt: number, reduced: boolean, busy: boolean): void {
      focusLeft = busy ? MAGE_FACE.focusSeconds : Math.max(0, focusLeft - dt);
      const focused: boolean = focusLeft > 0;
      if (!reduced) {
        pass(resting, dt);
        pass(glancing, dt);
      }
      write(lids, reduced ? 0 : blink(dt));
      const calm: FaceLook = reduced ? REST_LOOKS[0].look : current(resting).look;
      const look: FaceLook = focused ? FOCUS_LOOK : calm;
      const glance: Glance = reduced ? AHEAD : current(glancing);
      for (const face of faces) {
        const target: number = face.aim(look, glance, focused ? MAGE_FACE.focusWander : 1);
        if (!shown) face.value = target;
        settle(face, target, dt);
      }
      shown = true;
    },
  };
}
