import type { BufferGeometry } from 'three';
import { BufferAttribute, InterleavedBufferAttribute } from 'three';

export type Vertices = BufferAttribute | InterleavedBufferAttribute;

export function isVertices(value: unknown): value is Vertices {
  return value instanceof BufferAttribute || value instanceof InterleavedBufferAttribute;
}

function attributeLayout(name: string, value: unknown): string {
  if (!isVertices(value)) return name;
  const stride: number = value instanceof InterleavedBufferAttribute ? value.data.stride : value.itemSize;
  const offset: number = value instanceof InterleavedBufferAttribute ? value.offset : 0;
  return [name, value.array.constructor.name, value.itemSize, value.normalized, stride, offset].join(':');
}

export function layoutOf(geometry: BufferGeometry): string {
  return Object.entries(geometry.attributes).map(([name, value]: [string, unknown]): string => attributeLayout(name, value)).toSorted().join('|');
}
