import { BufferAttribute, InterleavedBufferAttribute, Mesh } from 'three';
import type { BufferGeometry, Object3D, TypedArray } from 'three';

export const REAL_NUMBERS = { name: 'storm_real_numbers' } as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface Stored {
  readonly array: TypedArray;
  readonly stride: number;
  readonly offset: number;
}

export interface LoadedScenes {
  readonly scenes: readonly Object3D[];
}

export interface RealNumbersPlugin {
  readonly name: string;
  afterRoot(loaded: LoadedScenes): Promise<void>;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

function stored(attribute: Attribute): Stored {
  if (attribute instanceof InterleavedBufferAttribute) return { array: attribute.data.array, stride: attribute.data.stride, offset: attribute.offset };
  return { array: attribute.array, stride: attribute.itemSize, offset: 0 };
}

export function readAsWhole(attribute: Attribute): boolean {
  if (attribute.normalized) return false;
  const { array }: Stored = stored(attribute);
  return !(array instanceof Float32Array) && !(array instanceof Float64Array);
}

function floatsOf({ array, stride, offset }: Stored, count: number, width: number): Float32Array {
  if (stride === width) return new Float32Array(array);
  const values: Float32Array = new Float32Array(count * width);
  for (let at: number = 0; at < count; at += 1) {
    for (let slot: number = 0; slot < width; slot += 1) values[at * width + slot] = array[at * stride + offset + slot] ?? 0;
  }
  return values;
}

export function realAttribute(attribute: Attribute): Attribute {
  if (!readAsWhole(attribute)) return attribute;
  const real: BufferAttribute = new BufferAttribute(floatsOf(stored(attribute), attribute.count, attribute.itemSize), attribute.itemSize);
  real.name = attribute.name;
  return real;
}

export function realGeometry(scenes: readonly Object3D[]): void {
  const made: Map<Attribute, Attribute> = new Map<Attribute, Attribute>();
  const real = (attribute: Attribute): Attribute => {
    const known: Attribute | undefined = made.get(attribute);
    if (known !== undefined) return known;
    const fresh: Attribute = realAttribute(attribute);
    made.set(attribute, fresh);
    return fresh;
  };
  for (const scene of scenes) {
    scene.traverse((object: Object3D): void => {
      if (!isMesh(object)) return;
      const geometry: BufferGeometry = object.geometry;
      for (const [name, attribute] of Object.entries(geometry.attributes)) {
        if (readAsWhole(attribute)) geometry.setAttribute(name, real(attribute));
      }
    });
  }
}

export function realNumbers(): RealNumbersPlugin {
  return {
    name: REAL_NUMBERS.name,
    afterRoot(loaded: LoadedScenes): Promise<void> {
      realGeometry(loaded.scenes);
      return Promise.resolve();
    },
  };
}
