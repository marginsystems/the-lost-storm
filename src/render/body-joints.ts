import type { Object3D } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import { bodyRoles, boneNamed, spineBelow, type BodyRoles } from '../lobby/lobby-life.ts';

const CHEST_JOINTS: number = 2;

export interface BodyJoints {
  readonly head: Object3D | undefined;
  readonly neck: Object3D | undefined;
  readonly chest: readonly Object3D[];
  readonly upperChest: Object3D | undefined;
  readonly arms: readonly Object3D[];
  readonly hips: Object3D | null;
}

function upperArms(root: Object3D, names: readonly string[]): Object3D[] {
  const arms: Object3D[] = names.flatMap((name: string): Object3D[] => {
    const bone: Object3D | null = boneNamed(root, name);
    return bone === null ? [] : [bone];
  });
  return arms.filter((bone: Object3D): boolean => bone.parent === null || !arms.includes(bone.parent));
}

export function bodyJoints(root: Object3D, parts: RigDef['bodyParts']): BodyJoints {
  const roles: BodyRoles = bodyRoles(parts);
  const head: Object3D | undefined = boneNamed(root, roles.head) ?? undefined;
  const spine: Object3D[] = spineBelow(head ?? null, roles.torso);
  const above: Object3D | null = head?.parent ?? null;
  const neck: Object3D | undefined = above === null || spine.includes(above) ? undefined : above;
  const chest: Object3D[] = spine.slice(-CHEST_JOINTS);
  const upperChest: Object3D | undefined = chest.at(-1) ?? spineBelow(head ?? null, parts['chest'] ?? []).at(-1);
  return { head, neck, chest, upperChest, arms: upperArms(root, parts['arms'] ?? []), hips: spine[0]?.parent ?? null };
}
