import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { type Matrix4, Vector3 } from 'three';

export const MESH_PIECE = { near: 0.06 } as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface Welded {
  readonly spots: Uint32Array;
  readonly count: number;
}

function welded(position: Attribute): Welded {
  const seen: Map<string, number> = new Map<string, number>();
  const spots: Uint32Array = new Uint32Array(position.count);
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    const key: string = `${position.getX(vertex)},${position.getY(vertex)},${position.getZ(vertex)}`;
    const spot: number = seen.get(key) ?? seen.size;
    seen.set(key, spot);
    spots[vertex] = spot;
  }
  return { spots, count: seen.size };
}

function headOf(links: Uint32Array, spot: number): number {
  let at: number = spot;
  for (let above: number = links[at] ?? at; above !== at; above = links[at] ?? at) {
    links[at] = links[above] ?? above;
    at = above;
  }
  return at;
}

function nearest(position: Attribute, space: Matrix4, spot: Vector3): number | null {
  const point: Vector3 = new Vector3();
  let best: number | null = null;
  let gap: number = MESH_PIECE.near;
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    const away: number = point.fromBufferAttribute(position, vertex).applyMatrix4(space).distanceTo(spot);
    if (away >= gap) continue;
    gap = away;
    best = vertex;
  }
  return best;
}

export function pieceAt(geometry: BufferGeometry, space: Matrix4, spot: Vector3): (vertex: number) => boolean {
  const position: Attribute = geometry.getAttribute('position');
  const start: number | null = nearest(position, space, spot);
  if (start === null) return (): boolean => false;
  const { spots, count }: Welded = welded(position);
  const links: Uint32Array = Uint32Array.from({ length: count }, (_none: unknown, spotIndex: number): number => spotIndex);
  const corner = (at: number): number => spots[geometry.index === null ? at : geometry.index.getX(at)] ?? 0;
  const corners: number = geometry.index?.count ?? position.count;
  for (let at: number = 0; at + 2 < corners; at += 3) {
    const head: number = headOf(links, corner(at));
    links[headOf(links, corner(at + 1))] = head;
    links[headOf(links, corner(at + 2))] = head;
  }
  const piece: number = headOf(links, spots[start] ?? 0);
  return (vertex: number): boolean => headOf(links, spots[vertex] ?? 0) === piece;
}
