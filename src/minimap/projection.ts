import type { Vec2 } from '../../sim/math.ts';
import type { ElementSize } from '../render/element-size.ts';
import type { WorldBox } from './zone-fit.ts';

export interface MapFrame {
  readonly scale: number;
  readonly squash: number;
  readonly centreX: number;
  readonly centreY: number;
  readonly focusX: number;
  readonly focusZ: number;
}

export interface MapMatrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

export interface EdgeMark {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly inside: boolean;
}

const DIAGONAL: number = Math.SQRT1_2;

interface CornerSurface {
  readonly size: ElementSize;
}

export function cornerProjection(surface: CornerSurface, focus: Vec2, scale: number, squash: number): MapMatrix {
  return mapMatrix({ scale, squash, centreX: surface.size.width / 2, centreY: surface.size.height / 2, focusX: focus.x, focusZ: focus.z });
}

export function mapMatrix(frame: MapFrame): MapMatrix {
  const a: number = DIAGONAL * frame.scale;
  const b: number = DIAGONAL * frame.scale * frame.squash;
  const c: number = -a;
  const d: number = b;
  return { a, b, c, d, e: frame.centreX - (a * frame.focusX + c * frame.focusZ), f: frame.centreY - (b * frame.focusX + d * frame.focusZ) };
}

export function toMap(matrix: MapMatrix, x: number, z: number): MapPoint {
  return { x: matrix.a * x + matrix.c * z + matrix.e, y: matrix.b * x + matrix.d * z + matrix.f };
}

export function boxInView(matrix: MapMatrix, box: WorldBox, width: number, height: number): boolean {
  const corners: readonly MapPoint[] = [toMap(matrix, box.minX, box.minZ), toMap(matrix, box.maxX, box.minZ), toMap(matrix, box.minX, box.maxZ), toMap(matrix, box.maxX, box.maxZ)];
  const beyond = (outside: (corner: MapPoint) => boolean): boolean => corners.every(outside);
  return !beyond((corner: MapPoint): boolean => corner.x < 0) && !beyond((corner: MapPoint): boolean => corner.x > width) && !beyond((corner: MapPoint): boolean => corner.y < 0) && !beyond((corner: MapPoint): boolean => corner.y > height);
}

export interface MapRadii {
  readonly horizontal: number;
  readonly vertical: number;
}

export function mapRadii(matrix: MapMatrix, radius: number): MapRadii {
  return { horizontal: radius * Math.hypot(matrix.a, matrix.c), vertical: radius * Math.hypot(matrix.b, matrix.d) };
}

export function toWorld(matrix: MapMatrix, x: number, y: number): { readonly x: number; readonly z: number } {
  const det: number = matrix.a * matrix.d - matrix.b * matrix.c;
  const px: number = x - matrix.e;
  const py: number = y - matrix.f;
  return { x: (matrix.d * px - matrix.c * py) / det, z: (matrix.a * py - matrix.b * px) / det };
}

export function headingOnMap(matrix: MapMatrix, facing: number): number {
  const dx: number = Math.sin(facing);
  const dz: number = Math.cos(facing);
  return Math.atan2(matrix.b * dx + matrix.d * dz, matrix.a * dx + matrix.c * dz);
}

export function edgeMark(point: MapPoint, width: number, height: number, margin: number, round: boolean = false): EdgeMark {
  const cx: number = width / 2;
  const cy: number = height / 2;
  const dx: number = point.x - cx;
  const dy: number = point.y - cy;
  const angle: number = Math.atan2(dy, dx);
  const halfW: number = cx - margin;
  const halfH: number = cy - margin;
  if (round) {
    const away: number = Math.hypot(dx, dy);
    const radius: number = Math.min(halfW, halfH);
    if (away <= radius) return { x: point.x, y: point.y, angle, inside: true };
    return { x: cx + (dx / away) * radius, y: cy + (dy / away) * radius, angle, inside: false };
  }
  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) return { x: point.x, y: point.y, angle, inside: true };
  const reach: number = Math.min(Math.abs(dx) > 0 ? halfW / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? halfH / Math.abs(dy) : Infinity);
  return { x: cx + dx * reach, y: cy + dy * reach, angle, inside: false };
}
