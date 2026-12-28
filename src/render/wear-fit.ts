import type { BufferGeometry, SkinnedMesh } from 'three';
import type { LoadedRig, LoadedWearable } from './character-library.ts';
import { fitToSkeleton } from './wearables.ts';

export interface FittedWearable {
  readonly wearable: LoadedWearable;
  readonly geometry: readonly BufferGeometry[];
}

export function fittedPieces(rig: LoadedRig, worn: LoadedWearable, anchor: SkinnedMesh): readonly BufferGeometry[] {
  const cached: readonly BufferGeometry[] | undefined = rig.fitted.get(worn.def.id);
  if (cached !== undefined) return cached;
  const made: BufferGeometry[] = worn.drawn.map((piece: SkinnedMesh): BufferGeometry => fitToSkeleton(piece, anchor.skeleton, `Wearable "${worn.def.id}" on rig "${rig.def.id}"`));
  rig.fitted.set(worn.def.id, made);
  return made;
}
