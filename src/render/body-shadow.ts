import type { Mesh, Object3D } from 'three';
import { MeshBasicMaterial } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { ContactShadowPool, ContactShadowSlot } from './contact-shadow.ts';
import { CONTACT_SHADOW, contactShadow } from './contact-shadow.ts';
import { skipRainMirror } from './rain-mirror.ts';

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

function placeSlot(slot: ContactShadowSlot, root: Object3D, y: number, scale: number): void {
  const { x, z }: Object3D['position'] = root.position;
  if (lean === null) {
    slot.place(x, y, z, scale, scale, scale, 0);
    return;
  }
  const away: number = BODY_LEAN.away * scale;
  slot.place(x + lean.x * away, y, z + lean.z * away, BODY_LEAN.wide * scale, scale, BODY_LEAN.long * scale, lean.turn);
}

export function createBodyShadow(root: Object3D, pool?: ContactShadowPool): BodyShadow {
  if (pool === undefined) {
    const shadow: Mesh = contactShadow();
    skipRainMirror(shadow);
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
  const slot: ContactShadowSlot = pool.take();
  let fadeMesh: Mesh | null = null;
  let fadeMaterial: MeshBasicMaterial | null = null;
  let opacity: number = 1;
  let lastParent: Object3D | null = null;
  let lastY: number = 0;
  let lastScale: number = 1;
  let following: boolean = false;
  const sync = (): void => {
    if (!following || lastParent === null || !root.visible || opacity <= 0) {
      slot.hide();
      if (fadeMesh !== null) fadeMesh.visible = false;
      return;
    }
    if (opacity >= 1) {
      if (fadeMesh !== null) {
        fadeMesh.visible = false;
        fadeMesh.removeFromParent();
      }
      placeSlot(slot, root, lastY + CONTACT_SHADOW.lift, lastScale);
      return;
    }
    slot.hide();
    if (fadeMesh === null) {
      fadeMesh = contactShadow();
      skipRainMirror(fadeMesh);
      if (fadeMesh.material instanceof MeshBasicMaterial) {
        fadeMaterial = fadeMesh.material.clone();
        fadeMesh.material = fadeMaterial;
      }
    }
    if (fadeMaterial !== null) fadeMaterial.opacity = CONTACT_SHADOW.opacity * opacity;
    if (fadeMesh.parent !== lastParent) lastParent.add(fadeMesh);
    lay(fadeMesh, root, lastY + CONTACT_SHADOW.lift, lastScale);
    fadeMesh.visible = true;
  };
  return {
    shade(amount: number): void {
      opacity = Math.min(1, Math.max(0, amount));
      sync();
    },
    follow(parent: Object3D | null, y: number, scale: number): void {
      lastParent = parent;
      lastY = y;
      lastScale = scale;
      following = true;
      sync();
    },
    detach(): void {
      following = false;
      lastParent = null;
      slot.hide();
      fadeMesh?.removeFromParent();
    },
    dispose(): void {
      following = false;
      lastParent = null;
      slot.release();
      fadeMesh?.removeFromParent();
      fadeMaterial?.dispose();
    },
  };
}
