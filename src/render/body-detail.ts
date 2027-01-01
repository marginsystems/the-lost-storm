import type { BufferGeometry, SkinnedMesh } from 'three';
import type { MonsterDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { BodyDetail } from '../settings/settings.ts';
import { fullShape, leanShape } from './lean-shape.ts';
import type { BodyMesh } from './wearables.ts';

export interface DetailedLook {
  readonly enemy?: Pick<MonsterDef, 'boss'>;
  readonly bystander?: boolean;
}

export interface ShapeLayer {
  attach(mesh: SkinnedMesh): void;
  detach(mesh: SkinnedMesh): void;
}

export interface BodyShapes {
  add(mesh: SkinnedMesh): SkinnedMesh;
  remove(mesh: SkinnedMesh): void;
  step(over: ShapeLayer | null, bodies: readonly BodyMesh[]): boolean;
}

let bystanders: BodyDetail = 'full';

export function drawBystanders(detail: BodyDetail): void {
  bystanders = detail;
}

function detailOf(look: DetailedLook, rig: string): BodyDetail {
  if (rig === MAGE_RIG) return 'full';
  if (look.enemy !== undefined) return look.enemy.boss === null ? 'lean' : 'full';
  return look.bystander === true ? bystanders : 'full';
}

export function createBodyShapes(look: DetailedLook, rig: string): BodyShapes {
  const meshes: Set<SkinnedMesh> = new Set<SkinnedMesh>();
  let drawn: BodyDetail = detailOf(look, rig);
  const shape = (mesh: SkinnedMesh): void => {
    const full: BufferGeometry = fullShape(mesh.geometry);
    mesh.geometry = drawn === 'lean' ? leanShape(full) : full;
  };
  return {
    add(mesh: SkinnedMesh): SkinnedMesh {
      meshes.add(mesh);
      shape(mesh);
      return mesh;
    },
    remove(mesh: SkinnedMesh): void {
      meshes.delete(mesh);
    },
    step(over: ShapeLayer | null, bodies: readonly BodyMesh[]): boolean {
      const asked: BodyDetail = detailOf(look, rig);
      if (asked === drawn) return false;
      drawn = asked;
      for (const body of bodies) body.mesh.geometry = body.baseGeometry;
      for (const mesh of meshes) {
        over?.detach(mesh);
        shape(mesh);
        over?.attach(mesh);
      }
      for (const body of bodies) body.baseGeometry = body.mesh.geometry;
      return true;
    },
  };
}
