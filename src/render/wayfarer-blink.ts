import { Float32BufferAttribute } from 'three';
import type { BufferGeometry, Mesh, Object3D } from 'three';

import { isMesh } from './rest-looks.ts';

const BLINK = { close: 76, open: 124, pauses: [3200, 4700, 3650, 5900] } as const;
const EXPRESSION = {
  focusHold: 850, engage: 88, release: 380, settle: 65, maxStep: 150,
  rest: 0.39, smile: 0.52, brow: 0.22, period: 19200, shift: 105,
  glances: [
    { start: 2130, end: 3080, across: 0.36, up: 0.08 },
    { start: 5630, end: 6990, across: -0.24, up: -0.11 },
    { start: 8740, end: 9340, across: 0.07, up: -0.19 },
    { start: 12530, end: 14060, across: -0.31, up: 0.09 },
    { start: 16200, end: 16900, across: 0.21, up: -0.04 },
  ],
} as const;
const LID = { x: 0.034, y: 1.697, halfWidth: 0.021, halfHeight: 0.016, rim: 0.004, back: 0.064, front: 0.0815, tuck: 0.004 } as const;

export interface Blink {
  update(now: number, busy?: boolean, fallen?: boolean): void;
  dispose(): void;
}

type Shape = 'close_eyes' | 'serious' | 'eyes_happy' | 'mouth_smile_01' | 'eyes_look_left' | 'eyes_look_right' | 'eyes_look_up' | 'eyes_look_down';

interface SculptedPart {
  readonly index: number;
  readonly values: number[];
  readonly shape: Shape;
}

function isShape(name: string, pose: Record<Shape, number>): name is Shape {
  return Object.hasOwn(pose, name);
}

function glance(now: number, shape: Record<Shape, number>, relaxed: number): void {
  const t: number = now % EXPRESSION.period;
  let x: number = 0;
  let y: number = 0;
  for (const { start, end, across, up } of EXPRESSION.glances) {
    if (t < start || t >= end) continue;
    const u: number = Math.min(1, (t - start) / EXPRESSION.shift, (end - t) / EXPRESSION.shift);
    const weight: number = u * u * (3 - 2 * u) * relaxed;
    x = across * weight;
    y = up * weight;
  }
  shape.eyes_look_left = Math.max(0, x);
  shape.eyes_look_right = Math.max(0, -x);
  shape.eyes_look_up = Math.max(0, y);
  shape.eyes_look_down = Math.max(0, -y);
}

interface FacePart {
  readonly mesh: Mesh;
  readonly rest: BufferGeometry;
  readonly shaped: BufferGeometry;
}

export function blinkAmount(now: number): number {
  const beat: number = BLINK.close + BLINK.open;
  const period: number = BLINK.pauses.reduce((total: number, pause: number): number => total + pause + beat, 0);
  let at: number = now % period;
  for (const pause of BLINK.pauses) {
    at -= pause;
    if (at < 0) return 0;
    if (at < beat) {
      const t: number = at < BLINK.close ? at / BLINK.close : (beat - at) / BLINK.open;
      return t * t * (3 - 2 * t);
    }
    at -= beat;
  }
  return 0;
}

function eyelidWeight(x: number, y: number, z: number): number {
  const edge: number = Math.min(LID.halfWidth - Math.abs(Math.abs(x) - LID.x), LID.halfHeight - Math.abs(y - LID.y), z - LID.back);
  return Math.min(1, Math.max(0, edge / LID.rim));
}

export function createWayfarerBlink(root: Object3D): Blink {
  const parts: FacePart[] = [];
  const authored: SculptedPart[] = [];
  const pose: Record<Shape, number> = { close_eyes: 0, serious: 0, eyes_happy: 0, mouth_smile_01: 0, eyes_look_left: 0, eyes_look_right: 0, eyes_look_up: 0, eyes_look_down: 0 };
  root.traverse((object: Object3D): void => {
    if (!isMesh(object)) return;
    const eye: boolean = object.name === 'Eyes' || object.userData['name'] === 'Eyes';
    const brow: boolean = object.name === 'Eyebrows' || object.userData['name'] === 'Eyebrows';
    if (!eye && !brow && object.name !== 'Head' && object.userData['name'] !== 'Head') return;
    const values: number[] | undefined = object.morphTargetInfluences;
    if (values !== undefined) {
      for (const [name, index] of Object.entries(object.morphTargetDictionary ?? {})) {
        if (isShape(name, pose)) authored.push({ shape: name, index, values });
      }
    }
    if (brow) return;
    const rest: BufferGeometry = object.geometry;
    if (!rest.hasAttribute('position') || (rest.morphAttributes.position?.length ?? 0) > 0) return;
    const pos = rest.getAttribute('position');
    const target: Float32Array = new Float32Array(pos.count * 3);
    for (let i: number = 0; i < pos.count; i += 1) {
      const x: number = pos.getX(i);
      const y: number = pos.getY(i);
      const z: number = pos.getZ(i);
      const weight: number = eye ? 1 : eyelidWeight(x, y, z);
      target[i * 3] = x;
      target[i * 3 + 1] = y + (LID.y - y) * weight;
      target[i * 3 + 2] = eye ? z - LID.tuck : z + Math.max(0, LID.front - z) * weight;
    }
    const shaped: BufferGeometry = rest.clone();
    shaped.morphTargetsRelative = false;
    shaped.morphAttributes.position = [new Float32BufferAttribute(target, 3)];
    object.geometry = shaped;
    object.updateMorphTargets();
    parts.push({ mesh: object, rest, shaped });
  });
  let last: number = 0;
  let focusedUntil: number = 0;
  let focus: number = 0;
  let shut: number = 0;
  return {
    update(now: number, busy: boolean = false, fallen: boolean = false): void {
      const dt: number = Math.max(0, Math.min(EXPRESSION.maxStep, now - last));
      last = now;
      if (busy) focusedUntil = now + EXPRESSION.focusHold;
      const ready: boolean = now < focusedUntil && !fallen;
      focus += (Number(ready) - focus) * (1 - Math.exp(-dt / (ready ? EXPRESSION.engage : EXPRESSION.release)));
      shut += (Number(fallen) - shut) * (1 - Math.exp(-dt / EXPRESSION.settle));
      if (now === 0) {
        focusedUntil = 0;
        focus = 0;
        shut = Number(fallen);
      }
      const amount: number = Math.max(shut, blinkAmount(now));
      for (const { mesh } of parts) if (mesh.morphTargetInfluences !== undefined) mesh.morphTargetInfluences[0] = amount;
      if (authored.length === 0) return;
      const relaxed: number = (1 - focus) * (1 - shut);
      const lift: number = Math.sin(Math.PI * (now % EXPRESSION.period) / EXPRESSION.period) ** 4;
      pose.close_eyes = amount;
      pose.serious = focus;
      pose.mouth_smile_01 = relaxed * (EXPRESSION.rest + EXPRESSION.smile * lift);
      pose.eyes_happy = relaxed * lift * EXPRESSION.brow;
      glance(now, pose, relaxed);
      for (const { values, shape, index } of authored) values[index] = pose[shape];
    },
    dispose(): void {
      for (const { values, index } of authored) values[index] = 0;
      for (const { mesh, rest, shaped } of parts) {
        mesh.geometry = rest;
        mesh.morphTargetInfluences = [];
        shaped.dispose();
      }
    },
  };
}
