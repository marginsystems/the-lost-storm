import type { Object3D } from 'three';
import { CircleGeometry, Color, DataTexture, InstancedMesh, LinearFilter, Mesh, MeshBasicMaterial, RGBAFormat } from 'three';
import { skipRainMirror } from './rain-mirror.ts';

export const CONTACT_SHADOW = {
  radius: 0.62,
  opacity: 0.62,
  lift: 0.025,
  segments: 20,
  textureSize: 32,
  falloff: 1.6,
  offset: -1,
  poolInitial: 128,
} as const;

export function contactAlpha(distance: number): number {
  const edge: number = Math.min(1, Math.max(0, distance));
  return Math.pow(1 - edge * edge, CONTACT_SHADOW.falloff);
}

function radialTexture(): DataTexture {
  const size: number = CONTACT_SHADOW.textureSize;
  const data: Uint8Array = new Uint8Array(size * size * 4);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const dx: number = ((x + 0.5) / size) * 2 - 1;
      const dy: number = ((y + 0.5) / size) * 2 - 1;
      const value: number = Math.round(contactAlpha(Math.hypot(dx, dy)) * 255);
      const at: number = (y * size + x) * 4;
      data[at] = value;
      data[at + 1] = value;
      data[at + 2] = value;
      data[at + 3] = 255;
    }
  }
  const texture: DataTexture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const CONTACT_SHADOW_NAME: string = 'contact-shadow';

interface ShadowParts {
  readonly geometry: CircleGeometry;
  readonly material: MeshBasicMaterial;
  readonly instanced: MeshBasicMaterial;
}

let shared: ShadowParts | null = null;

function shadowParts(): ShadowParts {
  if (shared === null) {
    const geometry: CircleGeometry = new CircleGeometry(CONTACT_SHADOW.radius, CONTACT_SHADOW.segments);
    geometry.rotateX(-Math.PI / 2);
    const material: MeshBasicMaterial = new MeshBasicMaterial({ color: new Color(0x000000), alphaMap: radialTexture(), transparent: true, opacity: CONTACT_SHADOW.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: CONTACT_SHADOW.offset, polygonOffsetUnits: CONTACT_SHADOW.offset });
    shared = { geometry, material, instanced: material.clone() };
  }
  return shared;
}

export function contactShadows(count: number): InstancedMesh {
  const { geometry, instanced } = shadowParts();
  const shadows: InstancedMesh = new InstancedMesh(geometry, instanced, count);
  shadows.renderOrder = 1;
  shadows.castShadow = false;
  shadows.receiveShadow = false;
  skipRainMirror(shadows);
  return shadows;
}

export function contactShadow(): Mesh {
  const { geometry, material } = shadowParts();
  const mesh: Mesh = new Mesh(geometry, material);
  mesh.position.y = CONTACT_SHADOW.lift;
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = CONTACT_SHADOW_NAME;
  return mesh;
}

export interface ContactShadowSlot {
  place(x: number, y: number, z: number, scaleX: number, scaleY: number, scaleZ: number, rotY: number): void;
  hide(): void;
  release(): void;
}

export interface ContactShadowPool {
  readonly mesh: InstancedMesh;
  readonly active: number;
  take(): ContactShadowSlot;
  dispose(): void;
}

interface PoolEntry {
  index: number;
  released: boolean;
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
}

const MATRIX_SIZE: number = 16;

function writeShadowMatrix(array: Float32Array, index: number, x: number, y: number, z: number, scaleX: number, scaleY: number, scaleZ: number, rotY: number): void {
  const offset: number = index * MATRIX_SIZE;
  const cos: number = rotY === 0 ? 1 : Math.cos(rotY);
  const sin: number = rotY === 0 ? 0 : Math.sin(rotY);
  array[offset] = cos * scaleX;
  array[offset + 1] = 0;
  array[offset + 2] = -sin * scaleX;
  array[offset + 3] = 0;
  array[offset + 4] = 0;
  array[offset + 5] = scaleY;
  array[offset + 6] = 0;
  array[offset + 7] = 0;
  array[offset + 8] = sin * scaleZ;
  array[offset + 9] = 0;
  array[offset + 10] = cos * scaleZ;
  array[offset + 11] = 0;
  array[offset + 12] = x;
  array[offset + 13] = y;
  array[offset + 14] = z;
  array[offset + 15] = 1;
}

function makePoolMesh(capacity: number): InstancedMesh {
  const mesh: InstancedMesh = contactShadows(capacity);
  mesh.name = CONTACT_SHADOW_NAME;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  skipRainMirror(mesh);
  return mesh;
}

export function createContactShadowPool(parent: Object3D, initialCapacity: number = CONTACT_SHADOW.poolInitial): ContactShadowPool {
  let capacity: number = Math.max(1, initialCapacity);
  let mesh: InstancedMesh = makePoolMesh(capacity);
  parent.add(mesh);
  const active: PoolEntry[] = [];

  const grow = (): void => {
    capacity *= 2;
    const next: InstancedMesh = makePoolMesh(capacity);
    if (active.length > 0 && mesh.instanceMatrix.array instanceof Float32Array && next.instanceMatrix.array instanceof Float32Array) {
      next.instanceMatrix.array.set(mesh.instanceMatrix.array.subarray(0, active.length * MATRIX_SIZE));
    }
    next.count = active.length;
    next.visible = active.length > 0;
    next.instanceMatrix.needsUpdate = true;
    const host: Object3D | null = mesh.parent;
    mesh.removeFromParent();
    mesh.dispose();
    mesh = next;
    if (host !== null) host.add(mesh);
  };

  const hideEntry = (entry: PoolEntry): void => {
    const slotIndex: number = entry.index;
    if (slotIndex < 0) return;
    const last: PoolEntry | undefined = active.pop();
    if (last !== undefined && last !== entry) {
      if (mesh.instanceMatrix.array instanceof Float32Array) {
        const src: number = last.index * MATRIX_SIZE;
        mesh.instanceMatrix.array.copyWithin(slotIndex * MATRIX_SIZE, src, src + MATRIX_SIZE);
      }
      last.index = slotIndex;
      active[slotIndex] = last;
    }
    entry.index = -1;
    mesh.count = active.length;
    mesh.visible = active.length > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    get mesh(): InstancedMesh {
      return mesh;
    },
    get active(): number {
      return active.length;
    },
    take(): ContactShadowSlot {
      const entry: PoolEntry = { index: -1, released: false, x: Number.NaN, y: Number.NaN, z: Number.NaN, scaleX: Number.NaN, scaleY: Number.NaN, scaleZ: Number.NaN, rotY: Number.NaN };
      return {
        place(x: number, y: number, z: number, scaleX: number, scaleY: number, scaleZ: number, rotY: number): void {
          if (entry.released) return;
          const fresh: boolean = entry.index < 0;
          if (fresh) {
            if (active.length >= capacity) grow();
            entry.index = active.length;
            active.push(entry);
            mesh.count = active.length;
            mesh.visible = true;
          }
          if (!fresh && entry.x === x && entry.y === y && entry.z === z && entry.scaleX === scaleX && entry.scaleY === scaleY && entry.scaleZ === scaleZ && entry.rotY === rotY) return;
          entry.x = x;
          entry.y = y;
          entry.z = z;
          entry.scaleX = scaleX;
          entry.scaleY = scaleY;
          entry.scaleZ = scaleZ;
          entry.rotY = rotY;
          if (mesh.instanceMatrix.array instanceof Float32Array) writeShadowMatrix(mesh.instanceMatrix.array, entry.index, x, y, z, scaleX, scaleY, scaleZ, rotY);
          mesh.instanceMatrix.needsUpdate = true;
        },
        hide(): void {
          hideEntry(entry);
        },
        release(): void {
          if (entry.released) return;
          entry.released = true;
          hideEntry(entry);
        },
      };
    },
    dispose(): void {
      for (const entry of active) {
        entry.index = -1;
        entry.released = true;
      }
      active.length = 0;
      mesh.removeFromParent();
      mesh.dispose();
    },
  };
}
