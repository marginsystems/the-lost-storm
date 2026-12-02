import { Float32BufferAttribute } from 'three';
import type { BufferGeometry, Mesh, Object3D } from 'three';

import { isMesh } from './rest-looks.ts';

const BLINK = { close: 76, open: 124, pauses: [3200, 4700, 3650, 5900] } as const;
const LID = { x: 0.034, y: 1.697, halfWidth: 0.021, halfHeight: 0.016, rim: 0.004, back: 0.064, front: 0.0815, tuck: 0.004 } as const;

export interface Blink {
  update(now: number): void;
  dispose(): void;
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
  root.traverse((object: Object3D): void => {
    if (!isMesh(object)) return;
    const eye: boolean = object.name === 'Eyes' || object.userData['name'] === 'Eyes';
    if (!eye && object.name !== 'Head' && object.userData['name'] !== 'Head') return;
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
  return {
    update(now: number): void {
      const amount: number = blinkAmount(now);
      for (const { mesh } of parts) if (mesh.morphTargetInfluences !== undefined) mesh.morphTargetInfluences[0] = amount;
    },
    dispose(): void {
      for (const { mesh, rest, shaped } of parts) {
        mesh.geometry = rest;
        mesh.morphTargetInfluences = [];
        shaped.dispose();
      }
    },
  };
}
