import type { Object3D } from 'three';
import { Vector3 } from 'three';
import type { RigContact } from '../../sim/content/types.ts';
import { createRestShadows, type RestJoint, type RestShadows } from './rest-shadows.ts';
import { findNode } from './character-loader.ts';
import { createWakeHand, wakeHandWeight, type WakeHand } from './wake-hand.ts';
import { restOffset, restWeight, type Contact } from './wake-pose.ts';

export interface WakeGrounding extends RestShadows {
  rest(share: number, floor: number): void;
  restore(): void;
}

export function createWakeGrounding(root: Object3D, defs: readonly RigContact[]): WakeGrounding {
  const contacts: readonly RestJoint[] = defs.flatMap((contact: RigContact): RestJoint[] => {
    const bone: Object3D | undefined = findNode(root, contact.bone);
    return bone === undefined ? [] : [{ bone, radius: contact.radius }];
  });
  const shadows: RestShadows = createRestShadows(contacts);
  const touching: Vector3 = new Vector3();
  let hand: WakeHand | null | undefined;
  return {
    ...shadows,
    rest(share: number, floor: number): void {
      root.updateMatrixWorld(true);
      const reached: Contact[] = contacts.map(({ bone, radius }): Contact => ({ y: bone.getWorldPosition(touching).y, radius }));
      root.position.y += restOffset(reached, floor) * restWeight(share);
      if (hand === undefined) hand = createWakeHand(root);
      hand?.plant(floor, wakeHandWeight(share));
    },
    restore(): void {
      hand?.restore();
    },
  };
}
