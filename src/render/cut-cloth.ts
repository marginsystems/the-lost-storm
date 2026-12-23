import type { MeshStandardMaterial } from 'three';

export const CUT_CLOTH = { cutoff: 0.5 } as const;

export function cutCloth(material: MeshStandardMaterial): void {
  if (!material.transparent || material.map === null || material.opacity < 1) return;
  material.transparent = false;
  material.depthWrite = true;
  material.alphaTest = CUT_CLOTH.cutoff;
}
