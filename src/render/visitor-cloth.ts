import type { Material, SkinnedMesh } from 'three';
import { MeshStandardMaterial } from 'three';
import { GHOST_LAYERS } from './ghost-layers.ts';
import { GHOST, type RigGlow, type VisitorFade } from './ghost-material.ts';
import { restLook, sameDrawState } from './rest-looks.ts';

export const SETTLED_VISITOR: VisitorFade = { visitor: true, dissolve: { value: 0 } };

interface Garment {
  readonly own: MeshStandardMaterial;
  readonly shared: MeshStandardMaterial;
}

export interface VisitorCloth {
  keep(mesh: SkinnedMesh, source: Material | Material[], key: string, make: (source: MeshStandardMaterial) => MeshStandardMaterial): void;
  forget(mesh: SkinnedMesh): void;
  step(opacity: number): void;
}

export function createVisitorCloth(fade: VisitorFade, glow: RigGlow): VisitorCloth {
  const garments = new Map<SkinnedMesh, Garment>();
  let settled: boolean = false;
  let dirty: boolean = false;
  return {
    keep(mesh, source, key, make): void {
      if (mesh.renderOrder !== GHOST_LAYERS.clothes || !(source instanceof MeshStandardMaterial) || source.transparent || source.opacity !== 1 || source.alphaMap !== null || source.alphaTest > 0) return;
      const own = mesh.material;
      if (!(own instanceof MeshStandardMaterial) || !own.customProgramCacheKey().startsWith(GHOST.visitorKey) || own.customProgramCacheKey().includes('wheelsteel')) return;
      const shared = restLook(source, `visitor|${mesh.geometry.uuid}|${key}`, (): MeshStandardMaterial => make(source));
      garments.set(mesh, { own, shared });
      dirty = true;
    },
    forget(mesh): void {
      const garment = garments.get(mesh);
      if (garment === undefined) return;
      mesh.material = garment.own;
      mesh.renderOrder = GHOST_LAYERS.clothes;
      garments.delete(mesh);
      dirty = true;
    },
    step(opacity): void {
      const flash = glow.flash.value;
      const hover = glow.hover.value;
      const calm: boolean = opacity === 1 && fade.dissolve.value === 0 && glow.lift.value === 0 && flash.r === 0 && flash.g === 0 && flash.b === 0 && hover.r === 0 && hover.g === 0 && hover.b === 0;
      if (settled === calm && !dirty) return;
      settled = calm;
      dirty = false;
      let slot: number = 0;
      for (const [mesh, { own, shared }] of garments) {
        slot += 1;
        const together: boolean = calm && sameDrawState(own, shared);
        mesh.material = together ? shared : own;
        mesh.renderOrder = GHOST_LAYERS.clothes - (together ? (GHOST_LAYERS.skin - GHOST_LAYERS.clothes) / (slot + 1) : 0);
      }
    },
  };
}
