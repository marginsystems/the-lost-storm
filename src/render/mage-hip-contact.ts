import type { Matrix4, SkinnedMesh } from 'three';
import { MathUtils, Vector3 } from 'three';

const HIP = {
  fitFrom: 0.68,
  fitTo: 0.78,
  surfaceFrom: 0.60,
  surfaceTo: 0.96,
  surfaceRear: 0.02,
  clearance: 0.008,
  edgeFallback: 0.5,
  minimumArea: 1e-8,
  cellSize: 0.05,
  halfWidth: 0.45,
  columns: 18,
  rows: 24,
} as const;

interface Face {
  readonly a: Vector3;
  readonly b: Vector3;
  readonly c: Vector3;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  abX: number;
  abY: number;
  acX: number;
  acY: number;
  inverseArea: number;
}

export interface MageHipContact {
  pose(intoPelvis: Matrix4): void;
  limit(point: Vector3, height: number, capsule: number): number;
}

function rowAt(y: number): number {
  return MathUtils.clamp(Math.floor(y / HIP.cellSize), 0, HIP.rows - 1);
}

function columnAt(x: number): number {
  return MathUtils.clamp(Math.floor((x + HIP.halfWidth) / HIP.cellSize), 0, HIP.columns - 1);
}

function updateFace(face: Face): void {
  const { a, b, c } = face;
  face.minX = Math.min(a.x, b.x, c.x);
  face.maxX = Math.max(a.x, b.x, c.x);
  face.minY = Math.min(a.y, b.y, c.y);
  face.maxY = Math.max(a.y, b.y, c.y);
  face.abX = b.x - a.x;
  face.abY = b.y - a.y;
  face.acX = c.x - a.x;
  face.acY = c.y - a.y;
  const area: number = face.abX * face.acY - face.abY * face.acX;
  face.inverseArea = Math.abs(area) < HIP.minimumArea ? 0 : 1 / area;
}

function depth(point: Vector3, face: Face): number {
  if (point.x < face.minX || point.x > face.maxX || point.y < face.minY || point.y > face.maxY || face.inverseArea === 0) return Infinity;
  const x: number = point.x - face.a.x;
  const y: number = point.y - face.a.y;
  const u: number = (x * face.acY - y * face.acX) * face.inverseArea;
  const v: number = (face.abX * y - face.abY * x) * face.inverseArea;
  if (u < 0 || v < 0 || u + v > 1) return Infinity;
  return face.a.z + u * (face.b.z - face.a.z) + v * (face.c.z - face.a.z);
}

export function createMageHipContact(mesh: SkinnedMesh, panels: ReadonlySet<number>): MageHipContact | null {
  const index = mesh.geometry.getIndex();
  if (index === null) return null;
  const positions = mesh.geometry.getAttribute('position');
  const vertices: Map<number, Vector3> = new Map<number, Vector3>();
  const vertex = (at: number): Vector3 => {
    const found: Vector3 | undefined = vertices.get(at);
    if (found !== undefined) return found;
    const made: Vector3 = new Vector3().fromBufferAttribute(positions, at);
    vertices.set(at, made);
    return made;
  };
  const faces: Face[] = [];
  for (let corner: number = 0; corner < index.count; corner += 3) {
    const a: number = index.getX(corner);
    const b: number = index.getX(corner + 1);
    const c: number = index.getX(corner + 2);
    if (panels.has(a) || panels.has(b) || panels.has(c)) continue;
    if (Math.max(positions.getY(a), positions.getY(b), positions.getY(c)) < HIP.surfaceFrom ||
        Math.min(positions.getY(a), positions.getY(b), positions.getY(c)) > HIP.surfaceTo ||
        Math.min(positions.getZ(a), positions.getZ(b), positions.getZ(c)) > HIP.surfaceRear) continue;
    const abX: number = positions.getX(b) - positions.getX(a);
    const abY: number = positions.getY(b) - positions.getY(a);
    const acX: number = positions.getX(c) - positions.getX(a);
    const acY: number = positions.getY(c) - positions.getY(a);
    if (abX * acY - abY * acX >= -HIP.minimumArea) continue;
    faces.push({ a: vertex(a), b: vertex(b), c: vertex(c), minX: 0, maxX: 0, minY: 0, maxY: 0, abX: 0, abY: 0, acX: 0, acY: 0, inverseArea: 0 });
  }
  if (faces.length === 0) return null;
  const cells: Face[][] = Array.from({ length: HIP.rows * HIP.columns }, (): Face[] => []);
  const occupied: Face[][] = [];
  return {
    pose(intoPelvis: Matrix4): void {
      for (const [at, position] of vertices) mesh.getVertexPosition(at, position).applyMatrix4(intoPelvis);
      for (const cell of occupied) cell.length = 0;
      occupied.length = 0;
      for (const face of faces) {
        updateFace(face);
        const first: number = columnAt(face.minX);
        const right: number = columnAt(face.maxX);
        const top: number = rowAt(face.maxY);
        for (let row: number = rowAt(face.minY); row <= top; row += 1) {
          for (let column: number = first; column <= right; column += 1) {
            const cell: Face[] | undefined = cells[row * HIP.columns + column];
            if (cell === undefined) continue;
            if (cell.length === 0) occupied.push(cell);
            cell.push(face);
          }
        }
      }
    },
    limit(point: Vector3, height: number, capsule: number): number {
      if (height <= HIP.fitFrom) return capsule;
      let rear: number = Infinity;
      for (const face of cells[rowAt(point.y) * HIP.columns + columnAt(point.x)] ?? []) rear = Math.min(rear, depth(point, face));
      const surface: number = rear === Infinity ? capsule * HIP.edgeFallback : Math.min(0, rear - HIP.clearance - point.z);
      return Math.min(surface, MathUtils.lerp(capsule, surface, MathUtils.smoothstep(height, HIP.fitFrom, HIP.fitTo)));
    },
  };
}
