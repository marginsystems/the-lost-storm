import type { Mesh, Object3D } from 'three';
import { MeshBasicMaterial } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { CONTACT_SHADOW, contactShadow } from './contact-shadow.ts';

export const BODY_LEAN = { long: 1.75, wide: 0.86, away: 0.42 } as const;

interface Lean extends ReadonlyVec2 {
  readonly turn: number;
}

let lean: Lean | null = null;

export function leanBodyShadows(light: ReadonlyVec2 | null): void {
  const far: number = light === null ? 0 : Math.hypot(light.x, light.z);
  lean = light === null || far === 0 ? null : { x: -light.x / far, z: -light.z / far, turn: Math.atan2(-light.x, -light.z) };
}

function lay(shadow: Mesh, root: Object3D, y: number, scale: number): void {
  const { x, z }: Object3D['position'] = root.position;
  if (lean === null) {
    shadow.position.set(x, y, z);
    shadow.rotation.y = 0;
    shadow.scale.setScalar(scale);
    return;
  }
  const away: number = BODY_LEAN.away * scale;
  shadow.position.set(x + lean.x * away, y, z + lean.z * away);
  shadow.rotation.y = lean.turn;
  shadow.scale.set(BODY_LEAN.wide * scale, scale, BODY_LEAN.long * scale);
}

export interface BodyShadow {
  shade(amount: number): void;
  follow(parent: Object3D | null, y: number, scale: number): void;
  detach(): void;
  dispose(): void;
}

export function createBodyShadow(root: Object3D): BodyShadow {
  const shadow: Mesh = contactShadow();
  let ownShadow: MeshBasicMaterial | null = null;
  return {
    shade(amount: number): void {
      if (ownShadow === null) {
        if (!(shadow.material instanceof MeshBasicMaterial)) return;
        ownShadow = shadow.material.clone();
        shadow.material = ownShadow;
      }
      ownShadow.opacity = CONTACT_SHADOW.opacity * Math.min(1, Math.max(0, amount));
      shadow.visible = root.visible && ownShadow.opacity > 0;
    },
    follow(parent: Object3D | null, y: number, scale: number): void {
      if (parent !== null && shadow.parent !== parent) parent.add(shadow);
      lay(shadow, root, y + CONTACT_SHADOW.lift, scale);
      shadow.visible = root.visible && (ownShadow === null || ownShadow.opacity > 0);
    },
    detach(): void {
      shadow.removeFromParent();
    },
    dispose(): void {
      ownShadow?.dispose();
    },
  };
}
