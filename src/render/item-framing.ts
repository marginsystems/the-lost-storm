import type { Group, Matrix4, Object3D } from 'three';
import { Box3, BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Mesh, Vector3 } from 'three';
import type { LoadedWearable } from './character-loader.ts';

export const FRAMING = {
  charmShare: 0.22,
  cordReach: 0.8,
  wideFrom: 2,
  trunkFrom: 1.6,
  sleeveLift: Math.PI / 2,
  sleeveHang: -Math.PI / 2,
  handShare: 0.24,
  trunkWide: 0.92,
  gloveFrom: 0.12,
} as const;

export function boundsOf(posed: Group): Box3 {
  posed.updateMatrixWorld(true);
  return new Box3().setFromObject(posed, true);
}

function outerPoints(posed: Group, from: number): Vector3[] {
  const points: Vector3[] = [];
  posed.updateMatrixWorld(true);
  posed.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const geometry: unknown = node.geometry;
    if (!(geometry instanceof BufferGeometry)) return;
    const positions: unknown = geometry.getAttribute('position');
    if (!(positions instanceof BufferAttribute) && !(positions instanceof InterleavedBufferAttribute)) return;
    for (let index: number = 0; index < positions.count; index += 1) {
      const point: Vector3 = new Vector3().fromBufferAttribute(positions, index).applyMatrix4(node.matrixWorld);
      if (point.x >= from) points.push(point);
    }
  });
  return points;
}

function oneSleeve(posed: Group): Box3 {
  const whole: Box3 = boundsOf(posed);
  const size: Vector3 = whole.getSize(new Vector3());
  if (size.x < size.y * FRAMING.wideFrom) return whole;
  const points: Vector3[] = outerPoints(posed, whole.max.x - (whole.max.x - whole.getCenter(new Vector3()).x) * FRAMING.handShare);
  if (points.length === 0) return whole;
  const before: Matrix4 = posed.matrixWorld.clone().invert();
  posed.rotation.set(FRAMING.sleeveLift, 0, FRAMING.sleeveHang, 'ZYX');
  posed.updateMatrixWorld(true);
  const turn: Matrix4 = posed.matrixWorld.clone().multiply(before);
  return new Box3().setFromPoints(points.map((point: Vector3): Vector3 => point.applyMatrix4(turn)));
}

export function trunk(posed: Group): Box3 {
  const whole: Box3 = boundsOf(posed);
  const size: Vector3 = whole.getSize(new Vector3());
  if (size.x < size.y * FRAMING.trunkFrom) return whole;
  const middle: number = whole.getCenter(new Vector3()).x;
  const half: number = (size.y * FRAMING.trunkWide) / 2;
  return new Box3(new Vector3(middle - half, whole.min.y, whole.min.z), new Vector3(middle + half, whole.max.y, whole.max.z));
}

function eachVertex(posed: Group, visit: (local: Vector3, placed: Matrix4) => void): void {
  const point: Vector3 = new Vector3();
  posed.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const geometry: unknown = node.geometry;
    if (!(geometry instanceof BufferGeometry)) return;
    const positions: unknown = geometry.getAttribute('position');
    if (!(positions instanceof BufferAttribute) && !(positions instanceof InterleavedBufferAttribute)) return;
    for (let index: number = 0; index < positions.count; index += 1) visit(point.fromBufferAttribute(positions, index), node.matrixWorld);
  });
}

export function oneGlove(posed: Group): Box3 {
  posed.updateMatrixWorld(true);
  const modelled: Box3 = new Box3();
  eachVertex(posed, (local: Vector3): void => {
    modelled.expandByPoint(local);
  });
  if (modelled.isEmpty()) return boundsOf(posed);
  const from: number = modelled.getCenter(new Vector3()).x + (modelled.max.x - modelled.min.x) * 0.5 * FRAMING.gloveFrom;
  const box: Box3 = new Box3();
  eachVertex(posed, (local: Vector3, placed: Matrix4): void => {
    if (local.x >= from) box.expandByPoint(local.applyMatrix4(placed));
  });
  return box.isEmpty() ? boundsOf(posed) : box;
}

function belowCord(posed: Group, whole: Box3): Box3 {
  const cord: number = whole.min.y + (whole.max.y - whole.min.y) * FRAMING.cordReach;
  const pendant: Box3 = new Box3();
  posed.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const part: Box3 = new Box3().setFromObject(node, true);
    if (part.max.y < cord) pendant.union(part);
  });
  return pendant;
}

export function hanging(posed: Group): Box3 {
  const whole: Box3 = boundsOf(posed);
  const pendant: Box3 = belowCord(posed, whole);
  if (!pendant.isEmpty()) return pendant;
  const below: number = whole.min.y + (whole.max.y - whole.min.y) * FRAMING.charmShare;
  const box: Box3 = new Box3();
  eachVertex(posed, (local: Vector3, placed: Matrix4): void => {
    const point: Vector3 = local.clone().applyMatrix4(placed);
    if (point.y <= below) box.expandByPoint(point);
  });
  return box.isEmpty() ? whole : box;
}

export function framing(wearable: LoadedWearable): (posed: Group) => Box3 {
  let frame: (posed: Group) => Box3 = oneSleeve;
  switch (wearable.def.region) {
    case 'hands':
      frame = oneGlove;
      break;
    case 'chest':
      frame = trunk;
      break;
    case 'hair':
    case 'beard':
    case 'head':
    case 'legs':
    case 'stockings':
    case 'feet':
      frame = boundsOf;
      break;
    case 'neck':
      frame = hanging;
      break;
    case 'shoulders':
    case 'arms':
      break;
  }
  return frame;
}
