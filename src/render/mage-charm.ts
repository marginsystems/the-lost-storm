import type { BufferGeometry, MeshStandardMaterial } from 'three';
import { BufferAttribute, SkinnedMesh, SphereGeometry, CatmullRomCurve3, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WearRegion } from '../../sim/content/types.ts';

interface CharmPiece {
  readonly region: WearRegion;
  readonly meshes: readonly SkinnedMesh[];
  readonly materials: readonly MeshStandardMaterial[];
}

const NAVEL = {
  height: 0.987,
  tolerance: 0.007,
  front: 0.06,
  stud: 0.0025,
  loop: 0.005,
  wire: 0.001,
  clearance: 0.002,
  stone: 0.0034,
} as const;

function anchorVertex(geometry: BufferGeometry): number {
  const points = geometry.getAttribute('position');
  let nearest: number = NAVEL.tolerance;
  let anchor: number = -1;
  for (let i: number = 0; i < points.count; i += 1) {
    if (points.getZ(i) < NAVEL.front) continue;
    const distance: number = Math.hypot(points.getX(i), points.getY(i) - NAVEL.height);
    if (distance < nearest) {
      nearest = distance;
      anchor = i;
    }
  }
  return anchor;
}

function dropGeometry(source: BufferGeometry, index: number): BufferGeometry {
  const position = source.getAttribute('position');
  const x: number = position.getX(index);
  const y: number = position.getY(index);
  const z: number = position.getZ(index);
  const stud = new SphereGeometry(NAVEL.stud, 12, 8).translate(x, y, z);
  const path = new CatmullRomCurve3([
    new Vector3(x, y, z),
    new Vector3(x + NAVEL.loop * 0.78, y - NAVEL.loop, z + NAVEL.clearance),
    new Vector3(x, y - NAVEL.loop * 2, z + NAVEL.clearance * 1.5),
    new Vector3(x - NAVEL.loop * 0.78, y - NAVEL.loop, z + NAVEL.clearance),
  ], true);
  const loop = new TubeGeometry(path, 24, NAVEL.wire, 6, true);
  const stone = new SphereGeometry(NAVEL.stone, 8, 6).scale(1, 1.28, 0.72).translate(x, y - NAVEL.loop * 2, z + NAVEL.clearance * 1.5);
  const geometry: BufferGeometry = mergeGeometries([stud, loop, stone], true);
  stud.dispose();
  loop.dispose();
  stone.dispose();
  const count: number = geometry.getAttribute('position').count;
  for (const key of ['skinIndex', 'skinWeight']) {
    const input = source.getAttribute(key);
    const attribute = new BufferAttribute(key === 'skinIndex' ? new Uint16Array(count * 4) : new Float32Array(count * 4), 4);
    for (let i: number = 0; i < count; i += 1) attribute.setXYZW(i, input.getX(index), input.getY(index), input.getZ(index), input.getW(index));
    geometry.setAttribute(key, attribute);
  }
  return geometry;
}

export function mageCharm(pieces: readonly CharmPiece[], neutral: (mesh: SkinnedMesh) => BufferGeometry): SkinnedMesh | null {
  const neck: CharmPiece | undefined = pieces.find((piece: CharmPiece): boolean => piece.region === 'neck');
  const metal: MeshStandardMaterial | undefined = neck?.materials.find((material: MeshStandardMaterial): boolean => material.name !== 'cord');
  if (metal === undefined) return null;
  const gem: MeshStandardMaterial = neck?.materials.at(-1) ?? metal;
  for (const piece of pieces) {
    if (piece.region !== 'chest') continue;
    for (const mesh of piece.meshes) {
      if (Array.isArray(mesh.material) || mesh.material.name !== 'skin') continue;
      const source: BufferGeometry = neutral(mesh);
      const index: number = anchorVertex(source);
      if (index < 0) continue;
      const drop = new SkinnedMesh(dropGeometry(source, index), [metal, metal, gem]);
      drop.position.copy(mesh.position);
      drop.quaternion.copy(mesh.quaternion);
      drop.scale.copy(mesh.scale);
      drop.frustumCulled = false;
      drop.bind(mesh.skeleton, mesh.bindMatrix);
      return drop;
    }
  }
  return null;
}
