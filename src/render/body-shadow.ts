import type { Mesh, Object3D } from 'three';
import { MeshBasicMaterial } from 'three';
import { CONTACT_SHADOW, contactShadow } from './contact-shadow.ts';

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
      shadow.position.set(root.position.x, y + CONTACT_SHADOW.lift, root.position.z);
      shadow.scale.setScalar(scale);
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
