import type { Frustum, FrustumArray, InstancedMesh, Intersection, Raycaster, Scene } from 'three';
import { InstancedBufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Sphere } from 'three';
import { sceneOf } from './scene-hooks.ts';

export interface PropPlacements {
  readonly count: number;
  readonly instanceMatrix: Pick<InstancedBufferAttribute, 'version'>;
  getMatrixAt(index: number, matrix: Matrix4): Matrix4;
}

const placements: WeakMap<InstancedMesh, PropPlacements> = new WeakMap();

interface ReflectedProps {
  readonly scene: Scene;
  readonly main: Frustum;
}

let reflection: ReflectedProps | null = null;

export function drawReflectedProps(scene: Scene, main: Frustum, draw: () => void): void {
  const previous: ReflectedProps | null = reflection;
  reflection = { scene, main };
  try {
    draw();
  } finally {
    reflection = previous;
  }
}

export function propPlacements(mesh: InstancedMesh): PropPlacements {
  return placements.get(mesh) ?? mesh;
}

function separateData(mesh: InstancedMesh): boolean {
  if (mesh.instanceColor !== null || mesh.morphTexture !== null) return true;
  for (const attribute of Object.values(mesh.geometry.attributes)) {
    if (attribute instanceof InstancedBufferAttribute || (attribute instanceof InterleavedBufferAttribute && attribute.data instanceof InstancedInterleavedBuffer)) return true;
  }
  return false;
}

export function cullStaticProps(mesh: InstancedMesh, shadowsEnabled: (() => boolean) | null = null): void {
  const total: number = mesh.count;
  if (total < 2 || (mesh.castShadow && shadowsEnabled === null) || separateData(mesh)) return;
  if (mesh.boundingSphere === null) mesh.computeBoundingSphere();
  const source: Sphere | null = mesh.geometry.boundingSphere;
  if (source === null) return;
  const matrix: Matrix4 = new Matrix4();
  const bounds: Sphere[] = [];
  const slots: Uint32Array = new Uint32Array(total);
  for (let index: number = 0; index < total; index += 1) {
    mesh.getMatrixAt(index, matrix);
    bounds.push(source.clone().applyMatrix4(matrix));
    slots[index] = index;
  }
  const world: Sphere = new Sphere();
  const all = mesh.instanceMatrix.array.slice();
  const getMatrixAt = (index: number, out: Matrix4): Matrix4 => out.fromArray(all, index * mesh.instanceMatrix.itemSize);
  const mirrorOnly: number[] = [];
  const place = (slot: number, index: number): boolean => {
    if (slots[slot] === index) return false;
    slots[slot] = index;
    mesh.setMatrixAt(slot, getMatrixAt(index, matrix));
    return true;
  };
  placements.set(mesh, { count: total, instanceMatrix: { version: mesh.instanceMatrix.version }, getMatrixAt });
  const raycast = mesh.raycast.bind(mesh);
  mesh.raycast = (ray: Raycaster, hits: Intersection[]): void => {
    const shown: number = mesh.count;
    const placed = mesh.instanceMatrix.array;
    mesh.count = total;
    mesh.instanceMatrix.array = all;
    try {
      raycast(ray, hits);
    } finally {
      mesh.instanceMatrix.array = placed;
      mesh.count = shown;
    }
  };
  mesh.intersectsFrustum = (view: Frustum | FrustumArray): boolean => {
    const whole: boolean = mesh.castShadow && (shadowsEnabled === null || shadowsEnabled());
    const visible: boolean = view.intersectsObject(mesh);
    if (whole && mesh.count === total && mirrorOnly.length === 0) return visible;
    if (!whole && !visible) return false;
    const main: Frustum | null = !whole && reflection !== null && !Array.isArray(mesh.material) && !mesh.material.transparent && sceneOf(mesh) === reflection.scene ? reflection.main : null;
    mirrorOnly.length = 0;
    let count: number = 0;
    let drawn: number = 0;
    let changed: boolean = false;
    for (let index: number = 0; index < total; index += 1) {
      const reach: Sphere | undefined = bounds[index];
      if (reach === undefined) continue;
      const seen: boolean = whole || view.intersectsSphere(world.copy(reach).applyMatrix4(mesh.matrixWorld));
      if (main === null ? !seen : !main.intersectsSphere(world)) {
        if (seen) mirrorOnly.push(index);
        continue;
      }
      if (place(count, index)) changed = true;
      count += 1;
      if (seen) drawn = count;
    }
    for (const index of mirrorOnly) {
      if (place(count, index)) changed = true;
      count += 1;
      drawn = count;
    }
    mesh.count = drawn;
    if (changed) mesh.instanceMatrix.needsUpdate = true;
    return visible && drawn > 0;
  };
}
