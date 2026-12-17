import type { Accessor, Document, Mesh, PrimitiveTarget } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const HAIR_HELM = {
  model: 'public/models/characters/dawn-mage.glb',
  mesh: 'hair',
  target: 'MageHairHelm',
  longThresholdY: 1.15,
  backLockMaxZ: -0.068,
  core: [0, 1.375, -0.015] as const,
  blendStartY: 1.16,
  blendEndY: 1.40,
  xPull: 0.3,
  yDrop: 0.012,
  napeZ: -0.068,
  sideCurveZ: 0.008,
  sideRefX: 0.06,
  zPull: 1.0,
  skullCenterY: 1.388,
  skullCenterZ: -0.008,
  skullRadiusX: 0.062,
  skullRadiusY: 0.064,
  skullRadiusZ: 0.065,
  skullClearance: 0.002,
  neckBackZ: -0.056,
} as const;

function smoothstep(value: number): number {
  const clamped: number = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

interface ComponentBounds {
  readonly minY: Float32Array;
  readonly maxZ: Float32Array;
}

function componentBounds(positions: Accessor, indices: Accessor | null): ComponentBounds {
  const count: number = positions.getCount();
  const parent: Int32Array = new Int32Array(count);
  for (let i: number = 0; i < count; i += 1) parent[i] = i;
  const find = (x: number): number => {
    let cur: number = x;
    while ((parent[cur] ?? cur) !== cur) {
      const next: number = parent[cur] ?? cur;
      parent[cur] = parent[next] ?? next;
      cur = next;
    }
    return cur;
  };
  const union = (a: number, b: number): void => {
    const ra: number = find(a);
    const rb: number = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  if (indices !== null) {
    for (let i: number = 0; i + 2 < indices.getCount(); i += 3) {
      const a: number = indices.getScalar(i);
      const b: number = indices.getScalar(i + 1);
      const c: number = indices.getScalar(i + 2);
      union(a, b);
      union(b, c);
    }
  }
  const minYByRoot: Map<number, number> = new Map<number, number>();
  const maxZByRoot: Map<number, number> = new Map<number, number>();
  const point: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    positions.getElement(i, point);
    const root: number = find(i);
    const y: number = point[1] ?? 0;
    const z: number = point[2] ?? 0;
    const prevY: number | undefined = minYByRoot.get(root);
    if (prevY === undefined || y < prevY) minYByRoot.set(root, y);
    const prevZ: number | undefined = maxZByRoot.get(root);
    if (prevZ === undefined || z > prevZ) maxZByRoot.set(root, z);
  }
  const minY: Float32Array = new Float32Array(count);
  const maxZ: Float32Array = new Float32Array(count);
  for (let i: number = 0; i < count; i += 1) {
    const root: number = find(i);
    minY[i] = minYByRoot.get(root) ?? 0;
    maxZ[i] = maxZByRoot.get(root) ?? 0;
  }
  return { minY, maxZ };
}

function buildHelmDelta(positions: Accessor, indices: Accessor | null): Float32Array {
  const count: number = positions.getCount();
  const bounds: ComponentBounds = componentBounds(positions, indices);
  const delta: Float32Array = new Float32Array(count * 3);
  const point: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    positions.getElement(i, point);
    const x: number = point[0] ?? 0;
    const y: number = point[1] ?? 0;
    const z: number = point[2] ?? 0;
    const compMinY: number = bounds.minY[i] ?? 0;
    const compMaxZ: number = bounds.maxZ[i] ?? 0;
    const isLongBack: boolean = compMinY < HAIR_HELM.longThresholdY && compMaxZ <= HAIR_HELM.backLockMaxZ;
    if (!isLongBack) {
      delta[i * 3] = HAIR_HELM.core[0] - x;
      delta[i * 3 + 1] = HAIR_HELM.core[1] - y;
      delta[i * 3 + 2] = HAIR_HELM.core[2] - z;
    } else if (y > HAIR_HELM.blendStartY) {
      const t: number = smoothstep((y - HAIR_HELM.blendStartY) / (HAIR_HELM.blendEndY - HAIR_HELM.blendStartY));
      const nx: number = x * (1 - HAIR_HELM.xPull * t);
      const ny: number = y - HAIR_HELM.yDrop * t * t;
      const sideRatio: number = Math.min(1, Math.abs(nx) / HAIR_HELM.sideRefX);
      const targetZ: number = HAIR_HELM.napeZ + HAIR_HELM.sideCurveZ * sideRatio * sideRatio;
      let nz: number = z + (targetZ - z) * (HAIR_HELM.zPull * t);
      const ex: number = nx / HAIR_HELM.skullRadiusX;
      const ey: number = (ny - HAIR_HELM.skullCenterY) / HAIR_HELM.skullRadiusY;
      const under: number = 1 - ex * ex - ey * ey;
      if (under > 0) {
        const skullBackZ: number = HAIR_HELM.skullCenterZ - HAIR_HELM.skullRadiusZ * Math.sqrt(under) - HAIR_HELM.skullClearance;
        if (nz > skullBackZ) nz = skullBackZ;
      } else if (Math.abs(nx) < 0.045 && nz > HAIR_HELM.neckBackZ) {
        nz = HAIR_HELM.neckBackZ;
      }
      delta[i * 3] = nx - x;
      delta[i * 3 + 1] = ny - y;
      delta[i * 3 + 2] = nz - z;
    }
  }
  return delta;
}

function targetNamesOf(mesh: Mesh): string[] {
  const raw: unknown = mesh.getExtras()['targetNames'];
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry: unknown): entry is string => typeof entry === 'string');
}

function applyHairHelmTarget(document: Document): void {
  const mesh: Mesh | undefined = document.getRoot().listMeshes().find((candidate: Mesh): boolean => candidate.getName() === HAIR_HELM.mesh);
  if (mesh === undefined) throw new Error(`Missing mesh "${HAIR_HELM.mesh}" in ${HAIR_HELM.model}`);
  const buffer = document.getRoot().listBuffers()[0];
  if (buffer === undefined) throw new Error(`Missing buffer in ${HAIR_HELM.model}`);
  const names: string[] = targetNamesOf(mesh);
  const existingIndex: number = names.indexOf(HAIR_HELM.target);
  for (const primitive of mesh.listPrimitives()) {
    const positions: Accessor | null = primitive.getAttribute('POSITION');
    if (positions === null) continue;
    const posDelta: Accessor = document.createAccessor(`${HAIR_HELM.target}_POS`).setType('VEC3').setArray(buildHelmDelta(positions, primitive.getIndices())).setBuffer(buffer);
    const normDelta: Accessor = document.createAccessor(`${HAIR_HELM.target}_NORM`).setType('VEC3').setArray(new Float32Array(positions.getCount() * 3)).setBuffer(buffer);
    if (existingIndex >= 0) {
      const existing: PrimitiveTarget | undefined = primitive.listTargets()[existingIndex];
      if (existing !== undefined) {
        existing.getAttribute('POSITION')?.dispose();
        existing.getAttribute('NORMAL')?.dispose();
        existing.setAttribute('POSITION', posDelta).setAttribute('NORMAL', normDelta);
        continue;
      }
    }
    const target: PrimitiveTarget = document.createPrimitiveTarget(HAIR_HELM.target).setAttribute('POSITION', posDelta).setAttribute('NORMAL', normDelta);
    primitive.addTarget(target);
  }
  if (existingIndex < 0) {
    mesh.setExtras({ ...mesh.getExtras(), targetNames: [...names, HAIR_HELM.target] });
    const weights: number[] = mesh.getWeights();
    if (weights.length > 0) mesh.setWeights([...weights, 0]);
  }
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const document: Document = await io.read(HAIR_HELM.model);
  applyHairHelmTarget(document);
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(HAIR_HELM.model, document);
  console.log(`Updated ${HAIR_HELM.model} with morph target ${HAIR_HELM.target}`);
}

await main();
