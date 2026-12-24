import type { BufferGeometry, Camera, DirectionalLight, Object3D, Plane } from 'three';
import { Frustum, Group, InstancedMesh, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import { shadowReaches } from '../three-kit/seen-shadows.ts';
import { StillGroup } from '../three-kit/still-group.ts';
import { propCell } from './prop-cells.ts';

export const STILL_CELLS = { widest: 30 } as const;

export interface CellSight {
  readonly view: readonly Plane[];
  readonly shade: readonly Plane[] | null;
  readonly along: Vector3;
}

const UNMOVED: Vector3 = new Vector3();

class StillCell extends Group {
  readonly reach: Sphere = new Sphere();
}

const built: Set<StillCells> = new Set<StillCells>();

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

function isBatch(object: Object3D): object is InstancedMesh {
  return object instanceof InstancedMesh;
}

function sphereOf(mesh: Mesh): Sphere | null {
  const holder: InstancedMesh | BufferGeometry = isBatch(mesh) ? mesh : mesh.geometry;
  if (holder.boundingSphere === null) holder.computeBoundingSphere();
  return holder.boundingSphere;
}

function reachOf(object: Object3D): Sphere | null {
  const reach: Sphere = new Sphere();
  const loose: Mesh[] = [];
  object.updateMatrixWorld(true);
  object.traverse((part: Object3D): void => {
    if (!isMesh(part)) return;
    const sphere: Sphere | null = sphereOf(part);
    if (sphere === null || !part.frustumCulled) loose.push(part);
    else reach.union(sphere.clone().applyMatrix4(part.matrixWorld));
  });
  return loose.length > 0 || reach.isEmpty() || reach.radius > STILL_CELLS.widest ? null : reach;
}

export class StillCells extends StillGroup {
  private readonly cells: Map<string, StillCell> = new Map<string, StillCell>();
  private readonly held: InstancedMesh[] = [];

  constructor() {
    super();
    built.add(this);
  }

  hold(object: Object3D): void {
    if (isBatch(object)) this.held.push(object);
    const reach: Sphere | null = reachOf(object);
    if (reach === null) {
      this.add(object);
      return;
    }
    const cell: StillCell = this.cellAt(propCell(reach.center.x, reach.center.z));
    cell.reach.union(reach);
    cell.add(object);
    this.loosen();
  }

  narrow({ view, shade, along }: CellSight): void {
    for (const cell of this.cells.values()) cell.visible = shadowReaches(cell.reach, UNMOVED, view) || (shade !== null && shadowReaches(cell.reach, along, shade));
  }

  widen(): void {
    for (const cell of this.cells.values()) cell.visible = true;
  }

  override dispose(): void {
    built.delete(this);
    for (const mesh of this.held) mesh.dispose();
    super.dispose();
  }

  private cellAt(key: string): StillCell {
    const known: StillCell | undefined = this.cells.get(key);
    if (known !== undefined) return known;
    const cell: StillCell = new StillCell();
    this.cells.set(key, cell);
    this.add(cell);
    return cell;
  }
}

export function stillCellsIn(parent: Group): StillCells {
  const still: StillCells = new StillCells();
  parent.add(still);
  return still;
}

const lens: Matrix4 = new Matrix4();
const view: Frustum = new Frustum();
const along: Vector3 = new Vector3();

function sightOf(viewer: Camera, light: DirectionalLight): CellSight {
  viewer.updateMatrixWorld();
  view.setFromProjectionMatrix(lens.multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse), viewer.coordinateSystem, viewer.reversedDepth);
  if (!light.castShadow) return { view: view.planes, shade: null, along: UNMOVED };
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.updateMatrices(light);
  light.shadow.camera.getWorldDirection(along);
  return { view: view.planes, shade: [...view.planes, ...light.shadow.getFrustum().planes], along };
}

export function drawSeenCells(viewer: Camera, light: DirectionalLight, draw: () => void): void {
  const sight: CellSight = sightOf(viewer, light);
  for (const cells of built) cells.narrow(sight);
  try {
    draw();
  } finally {
    for (const cells of built) cells.widen();
  }
}
