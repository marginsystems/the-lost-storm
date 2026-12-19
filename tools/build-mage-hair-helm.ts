import type { Accessor, Document, Mesh, PrimitiveTarget } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';

const HAIR_HELM = {
  model: 'public/models/characters/dawn-mage.glb',
  mesh: 'hair',
  target: 'MageHairHelm',
  blendStartY: 0.96,
  blendEndY: 1.41,
  rootDropStartY: 1.24,
  rootDropEndY: 1.42,
  rootDropMax: 0.036,
  xPullCenter: 0.44,
  xLocalShrink: 0.18,
  zThickKeep: 0.72,
  napeZ: -0.070,
  sideCurveZ: 0.004,
  sideRefX: 0.06,
  skullCenterY: 1.384,
  skullCenterZ: -0.011,
  skullRadiusX: 0.064,
  skullRadiusY: 0.066,
  skullRadiusZ: 0.064,
  skullClearance: 0.001,
  neckClearanceZ: -0.066,
  backClearanceZ: -0.074,
  rimStart: 1.207,
  rimEnd: 1.29,
  rimDepth: -0.063,
  rimThickness: 0.48,
  rimWidth: 0.82,
  neckBend: 1.264,
  rootBend: 1.318,
  bendSpan: 0.036,
  neckEase: 0.018,
  rootEase: 0.016,
  sliceSigmaY: 0.026,
} as const;

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t: number = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lockIdsOf(positions: Accessor, indices: Accessor | null): Int32Array {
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
  const posMap: Map<string, number> = new Map<string, number>();
  const p: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    positions.getElement(i, p);
    const key: string = `${Math.round((p[0] ?? 0) * 2000)},${Math.round((p[1] ?? 0) * 2000)},${Math.round((p[2] ?? 0) * 2000)}`;
    const prev: number | undefined = posMap.get(key);
    if (prev !== undefined) union(i, prev);
    else posMap.set(key, i);
  }
  if (indices !== null) {
    for (let i: number = 0; i + 2 < indices.getCount(); i += 3) {
      union(indices.getScalar(i), indices.getScalar(i + 1));
      union(indices.getScalar(i + 1), indices.getScalar(i + 2));
    }
  }
  const ids: Int32Array = new Int32Array(count);
  for (let i: number = 0; i < count; i += 1) ids[i] = find(i);
  return ids;
}

function clearanceZAt(nx: number, ny: number): number {
  const ex: number = nx / HAIR_HELM.skullRadiusX;
  const ey: number = (ny - HAIR_HELM.skullCenterY) / HAIR_HELM.skullRadiusY;
  const under: number = 1 - ex * ex - ey * ey;
  const skullZ: number = under > 0 ? HAIR_HELM.skullCenterZ - HAIR_HELM.skullRadiusZ * Math.sqrt(under) - HAIR_HELM.skullClearance : 0;
  const neckMix: number = smoothstep(1.22, 1.30, ny);
  const torsoZ: number = lerp(HAIR_HELM.backClearanceZ, HAIR_HELM.neckClearanceZ, neckMix);
  const bodyFade: number = smoothstep(1.06, 1.16, ny) * (1 - smoothstep(0.065, 0.11, Math.abs(nx)));
  const bodyZ: number = torsoZ * bodyFade;
  return Math.min(skullZ, bodyZ);
}

function desiredCenterZ(y: number, origCz: number, nx: number): number {
  const t: number = smoothstep(HAIR_HELM.blendStartY, HAIR_HELM.blendEndY, y);
  const sideRatio: number = Math.min(1, Math.abs(nx) / HAIR_HELM.sideRefX);
  const topTarget: number = HAIR_HELM.napeZ + HAIR_HELM.sideCurveZ * sideRatio * sideRatio;
  const curveT: number = Math.pow(t, 1.55);
  return lerp(origCz, topTarget, curveT);
}

function computeSmoothNormals(positions: Float32Array, indices: Accessor | null): Float32Array {
  const vertCount: number = positions.length / 3;
  const accum: Float32Array = new Float32Array(positions.length);
  const keyToVerts: Map<string, number[]> = new Map<string, number[]>();
  for (let i: number = 0; i < vertCount; i += 1) {
    const key: string = `${Math.round((positions[i * 3] ?? 0) * 5000)},${Math.round((positions[i * 3 + 1] ?? 0) * 5000)},${Math.round((positions[i * 3 + 2] ?? 0) * 5000)}`;
    const bucket: number[] | undefined = keyToVerts.get(key);
    if (bucket !== undefined) bucket.push(i);
    else keyToVerts.set(key, [i]);
  }
  if (indices !== null) {
    for (let i: number = 0; i + 2 < indices.getCount(); i += 3) {
      const a: number = indices.getScalar(i);
      const b: number = indices.getScalar(i + 1);
      const c: number = indices.getScalar(i + 2);
      const ax: number = positions[a * 3] ?? 0;
      const ay: number = positions[a * 3 + 1] ?? 0;
      const az: number = positions[a * 3 + 2] ?? 0;
      const abx: number = (positions[b * 3] ?? 0) - ax;
      const aby: number = (positions[b * 3 + 1] ?? 0) - ay;
      const abz: number = (positions[b * 3 + 2] ?? 0) - az;
      const acx: number = (positions[c * 3] ?? 0) - ax;
      const acy: number = (positions[c * 3 + 1] ?? 0) - ay;
      const acz: number = (positions[c * 3 + 2] ?? 0) - az;
      const nx: number = aby * acz - abz * acy;
      const ny: number = abz * acx - abx * acz;
      const nz: number = abx * acy - aby * acx;
      accum[a * 3] = (accum[a * 3] ?? 0) + nx;
      accum[a * 3 + 1] = (accum[a * 3 + 1] ?? 0) + ny;
      accum[a * 3 + 2] = (accum[a * 3 + 2] ?? 0) + nz;
      accum[b * 3] = (accum[b * 3] ?? 0) + nx;
      accum[b * 3 + 1] = (accum[b * 3 + 1] ?? 0) + ny;
      accum[b * 3 + 2] = (accum[b * 3 + 2] ?? 0) + nz;
      accum[c * 3] = (accum[c * 3] ?? 0) + nx;
      accum[c * 3 + 1] = (accum[c * 3 + 1] ?? 0) + ny;
      accum[c * 3 + 2] = (accum[c * 3 + 2] ?? 0) + nz;
    }
  }
  const out: Float32Array = new Float32Array(positions.length);
  for (const group of keyToVerts.values()) {
    let sx: number = 0;
    let sy: number = 0;
    let sz: number = 0;
    for (const v of group) {
      sx += accum[v * 3] ?? 0;
      sy += accum[v * 3 + 1] ?? 0;
      sz += accum[v * 3 + 2] ?? 0;
    }
    const len: number = Math.hypot(sx, sy, sz);
    const nx: number = len > 1e-8 ? sx / len : 0;
    const ny: number = len > 1e-8 ? sy / len : 0;
    const nz: number = len > 1e-8 ? sz / len : -1;
    for (const v of group) {
      out[v * 3] = nx;
      out[v * 3 + 1] = ny;
      out[v * 3 + 2] = nz;
    }
  }
  return out;
}

function buildHelmMorph(positions: Accessor, normals: Accessor | null, indices: Accessor | null): { readonly posDelta: Float32Array; readonly normDelta: Float32Array } {
  const count: number = positions.getCount();
  const basePos: Float32Array = new Float32Array(count * 3);
  const morphedPos: Float32Array = new Float32Array(count * 3);
  const p: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    positions.getElement(i, p);
    basePos[i * 3] = p[0] ?? 0;
    basePos[i * 3 + 1] = p[1] ?? 0;
    basePos[i * 3 + 2] = p[2] ?? 0;
  }

  const lockIds: Int32Array = lockIdsOf(positions, indices);
  const lockMembers: Map<number, number[]> = new Map<number, number[]>();
  for (let i: number = 0; i < count; i += 1) {
    const id: number = lockIds[i] ?? 0;
    const list: number[] | undefined = lockMembers.get(id);
    if (list !== undefined) list.push(i);
    else lockMembers.set(id, [i]);
  }

  const invTwoSigma2: number = 1 / (2 * HAIR_HELM.sliceSigmaY * HAIR_HELM.sliceSigmaY);

  for (const members of lockMembers.values()) {
    const n: number = members.length;
    const cxArr: Float32Array = new Float32Array(n);
    const czArr: Float32Array = new Float32Array(n);
    const maxLocalZArr: Float32Array = new Float32Array(n);

    for (let a: number = 0; a < n; a += 1) {
      const ia: number = members[a] ?? 0;
      const ya: number = basePos[ia * 3 + 1] ?? 0;
      let wSum: number = 0;
      let sx: number = 0;
      let sz: number = 0;
      for (let b: number = 0; b < n; b += 1) {
        const ib: number = members[b] ?? 0;
        const dy: number = (basePos[ib * 3 + 1] ?? 0) - ya;
        if (Math.abs(dy) > HAIR_HELM.sliceSigmaY * 3.5) continue;
        const w: number = Math.exp(-dy * dy * invTwoSigma2);
        wSum += w;
        sx += (basePos[ib * 3] ?? 0) * w;
        sz += (basePos[ib * 3 + 2] ?? 0) * w;
      }
      cxArr[a] = wSum > 0 ? sx / wSum : (basePos[ia * 3] ?? 0);
      czArr[a] = wSum > 0 ? sz / wSum : (basePos[ia * 3 + 2] ?? 0);
    }

    for (let a: number = 0; a < n; a += 1) {
      const ia: number = members[a] ?? 0;
      const ya: number = basePos[ia * 3 + 1] ?? 0;
      const cza: number = czArr[a] ?? 0;
      let maxDz: number = 0;
      for (let b: number = 0; b < n; b += 1) {
        const ib: number = members[b] ?? 0;
        if (Math.abs((basePos[ib * 3 + 1] ?? 0) - ya) > 0.015) continue;
        const dz: number = (basePos[ib * 3 + 2] ?? 0) - cza;
        if (dz > maxDz) maxDz = dz;
      }
      maxLocalZArr[a] = maxDz;
    }

    for (let a: number = 0; a < n; a += 1) {
      const i: number = members[a] ?? 0;
      const x: number = basePos[i * 3] ?? 0;
      const y: number = basePos[i * 3 + 1] ?? 0;
      const z: number = basePos[i * 3 + 2] ?? 0;
      const cx: number = cxArr[a] ?? x;
      const cz: number = czArr[a] ?? z;
      const t: number = smoothstep(HAIR_HELM.blendStartY, HAIR_HELM.blendEndY, y);
      const dropT: number = smoothstep(HAIR_HELM.rootDropStartY, HAIR_HELM.rootDropEndY, y);

      const targetCx: number = cx * (1 - HAIR_HELM.xPullCenter * t);
      const xLocalScale: number = 1 - HAIR_HELM.xLocalShrink * t;
      const nx: number = targetCx + (x - cx) * xLocalScale;
      const ny: number = y - HAIR_HELM.rootDropMax * dropT;

      const zThickScale: number = lerp(1, HAIR_HELM.zThickKeep, t);
      let targetCz: number = desiredCenterZ(ny, cz, targetCx);
      const frontLimit: number = clearanceZAt(targetCx, ny);
      const sliceFrontZ: number = targetCz + (maxLocalZArr[a] ?? 0) * zThickScale;
      if (frontLimit < 0 && sliceFrontZ > frontLimit) {
        targetCz -= sliceFrontZ - frontLimit;
      }
      const nz: number = targetCz + (z - cz) * zThickScale;

      const tuck: number = smoothstep(HAIR_HELM.rimStart, HAIR_HELM.rimEnd, ny);
      const rootZ: number = HAIR_HELM.rimDepth + (nz - targetCz) * HAIR_HELM.rimThickness + HAIR_HELM.sideCurveZ * (nx / HAIR_HELM.sideRefX) ** 2;
      morphedPos[i * 3] = nx * lerp(1, HAIR_HELM.rimWidth, tuck);
      morphedPos[i * 3 + 1] = ny;
      const neckEase: number = HAIR_HELM.neckEase * Math.exp(-(((ny - HAIR_HELM.neckBend) / HAIR_HELM.bendSpan) ** 2));
      const rootEase: number = HAIR_HELM.rootEase * Math.exp(-(((ny - HAIR_HELM.rootBend) / HAIR_HELM.bendSpan) ** 2));
      morphedPos[i * 3 + 2] = lerp(nz, rootZ, tuck) + rootEase - neckEase;
    }
  }

  const posDelta: Float32Array = new Float32Array(count * 3);
  for (let i: number = 0; i < count * 3; i += 1) {
    posDelta[i] = (morphedPos[i] ?? 0) - (basePos[i] ?? 0);
  }

  const morphedNorms: Float32Array = computeSmoothNormals(morphedPos, indices);
  const normDelta: Float32Array = new Float32Array(count * 3);
  const bn: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    if (normals !== null) normals.getElement(i, bn);
    else { bn[0] = 0; bn[1] = 0; bn[2] = -1; }
    normDelta[i * 3] = (morphedNorms[i * 3] ?? 0) - (bn[0] ?? 0);
    normDelta[i * 3 + 1] = (morphedNorms[i * 3 + 1] ?? 0) - (bn[1] ?? 0);
    normDelta[i * 3 + 2] = (morphedNorms[i * 3 + 2] ?? 0) - (bn[2] ?? 0);
  }
  return { posDelta, normDelta };
}

function targetNamesOf(mesh: Mesh): string[] {
  const raw: unknown = mesh.getExtras()['targetNames'];
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry: unknown): entry is string => typeof entry === 'string');
}

export function applyHairHelmTarget(document: Document): void {
  const mesh: Mesh | undefined = document.getRoot().listMeshes().find((candidate: Mesh): boolean => candidate.getName() === HAIR_HELM.mesh);
  if (mesh === undefined) throw new Error(`Missing mesh "${HAIR_HELM.mesh}" in ${HAIR_HELM.model}`);
  const buffer = document.getRoot().listBuffers()[0];
  if (buffer === undefined) throw new Error(`Missing buffer in ${HAIR_HELM.model}`);
  const names: string[] = targetNamesOf(mesh);
  const existingIndex: number = names.indexOf(HAIR_HELM.target);
  for (const primitive of mesh.listPrimitives()) {
    const positions: Accessor | null = primitive.getAttribute('POSITION');
    if (positions === null) continue;
    const { posDelta: posArr, normDelta: normArr } = buildHelmMorph(positions, primitive.getAttribute('NORMAL'), primitive.getIndices());
    const posDelta: Accessor = document.createAccessor(`${HAIR_HELM.target}_POS`).setType('VEC3').setArray(posArr).setBuffer(buffer);
    const normDelta: Accessor = document.createAccessor(`${HAIR_HELM.target}_NORM`).setType('VEC3').setArray(normArr).setBuffer(buffer);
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
  const buffer = document.getRoot().listBuffers()[0];
  if (buffer !== undefined) for (const accessor of document.getRoot().listAccessors()) if (accessor.getBuffer() === null) accessor.setBuffer(buffer);
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(HAIR_HELM.model, document);
  console.log(`Updated ${HAIR_HELM.model} with morph target ${HAIR_HELM.target}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
