import { BufferAttribute, Color, MeshStandardMaterial } from 'three';
import type { BufferGeometry, InterleavedBufferAttribute, SkinnedMesh } from 'three';
import { isBareSkin } from './bare-skin.ts';
import { shareWearGeometry } from './wearables.ts';

const WHITE: string = '#ffffff';

function tintGeometry(source: BufferGeometry, colour: Color): BufferGeometry {
  const count: number = source.getAttribute('position').count;
  const current: BufferAttribute | InterleavedBufferAttribute | undefined = source.attributes['color'];
  const channels: number = current?.itemSize === 4 ? 4 : 3;
  const tint: BufferAttribute = new BufferAttribute(new Float32Array(count * channels), channels);
  for (let vertex: number = 0; vertex < count; vertex += 1) {
    tint.setXYZ(vertex, colour.r * (current?.getX(vertex) ?? 1), colour.g * (current?.getY(vertex) ?? 1), colour.b * (current?.getZ(vertex) ?? 1));
    if (current?.itemSize === 4) tint.setW(vertex, current.getW(vertex));
  }
  return shareWearGeometry(source).setAttribute('color', tint);
}

export function tintWearPieces(pieces: readonly SkinnedMesh[], baseTints: Readonly<Record<string, string>> | undefined, frameTints?: Readonly<Record<string, string>>): readonly SkinnedMesh[] {
  const tints: Readonly<Record<string, string>> | undefined = frameTints === undefined ? baseTints : { ...baseTints, ...frameTints };
  if (tints === undefined || Object.keys(tints).length === 0) return pieces;
  const materials: Map<MeshStandardMaterial, MeshStandardMaterial> = new Map();
  return pieces.map((piece: SkinnedMesh): SkinnedMesh => {
    const source: unknown = piece.material;
    if (!(source instanceof MeshStandardMaterial) || isBareSkin(source.name) || source.userData['fixedTrim'] === true) return piece;
    const material: MeshStandardMaterial = materials.get(source) ?? source.clone();
    material.vertexColors = true;
    materials.set(source, material);
    const tinted: SkinnedMesh = piece.clone();
    piece.updateWorldMatrix(true, false);
    piece.matrixWorld.decompose(tinted.position, tinted.quaternion, tinted.scale);
    tinted.material = material;
    tinted.geometry = tintGeometry(piece.geometry, new Color(tints[piece.name] ?? tints[piece.parent?.name ?? ''] ?? WHITE));
    return tinted;
  });
}
