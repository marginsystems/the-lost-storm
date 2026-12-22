import type { Accessor, Document, Mesh, Primitive } from '@gltf-transform/core';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { longLockStrips, paintedCorners, type LockStrip } from './build-mage-hair-textures.ts';
import { packWeights } from './mage-hair-shape.ts';

type TypedArray = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

const VERTICES_PER_CARD: number = 46;
const TRIANGLES_PER_CARD: number = VERTICES_PER_CARD - 2;
const CARD_WEAVE: readonly number[] = [-2, -1, 0, 0, -1, 1];

interface Scalp {
  readonly positions: number[][];
  readonly indices: number[];
}

function required(accessor: Accessor | null): Accessor {
  if (accessor === null) throw new Error('Missing hair attribute');
  return accessor;
}

function resize(accessor: Accessor, count: number): void {
  const old: unknown = accessor.getArray();
  if (!(old instanceof Float32Array || old instanceof Uint8Array || old instanceof Uint16Array || old instanceof Uint32Array || old instanceof Int16Array || old instanceof Int8Array)) throw new Error('Missing hair array');
  const size: number = count * accessor.getElementSize();
  const array: TypedArray = old instanceof Float32Array ? new Float32Array(size)
    : old instanceof Uint8Array ? new Uint8Array(size)
    : old instanceof Int16Array ? new Int16Array(size)
    : old instanceof Uint16Array ? new Uint16Array(size)
    : old instanceof Int8Array ? new Int8Array(size)
    : new Uint32Array(size);
  array.set(old.subarray(0, size));
  accessor.setArray(array);
}

function resizeHair(part: Primitive, vertices: number, indices: number): void {
  resize(required(part.getIndices()), indices);
  for (const group of [part, ...part.listTargets()]) {
    for (const attribute of group.listAttributes()) resize(attribute, vertices);
  }
}

function cardCorners(first: number): number[] {
  const corners: number[] = [];
  for (let offset: number = 2; offset < VERTICES_PER_CARD; offset += 2) {
    for (const step of CARD_WEAVE) corners.push(first + offset + step);
  }
  return corners;
}

export function countCards(indices: readonly number[], vertices: number, from: number): number {
  let cards: number = 0;
  while (cardCorners(vertices + cards * VERTICES_PER_CARD).every((corner: number, k: number): boolean =>
    indices[from + cards * TRIANGLES_PER_CARD * 3 + k] === corner)) cards += 1;
  return cards;
}

function cut(accessor: Accessor, from: number, count: number): void {
  const kept: number = accessor.getCount() - count;
  for (let index: number = from; index < kept; index += 1) accessor.setElement(index, accessor.getElement(index + count, []));
  resize(accessor, kept);
}

export function removeMageCards(document: Document): void {
  for (const mesh of document.getRoot().listMeshes()) {
    for (const part of mesh.listPrimitives()) {
      const { scalpVertices, scalpIndices, ...extras } = part.getExtras();
      if (typeof scalpVertices !== 'number' || typeof scalpIndices !== 'number') continue;
      const indices: Accessor = required(part.getIndices());
      const corners: number[] = Array.from({ length: indices.getCount() }, (_: unknown, i: number): number => indices.getScalar(i));
      const cards: number = countCards(corners, scalpVertices, scalpIndices);
      if (cards === 0) throw new Error('Hair cards are marked but not found');
      const vertices: number = cards * VERTICES_PER_CARD;
      cut(indices, scalpIndices, cards * TRIANGLES_PER_CARD * 3);
      for (let i: number = scalpIndices; i < indices.getCount(); i += 1) indices.setScalar(i, indices.getScalar(i) - vertices);
      for (const group of [part, ...part.listTargets()]) {
        for (const attribute of group.listAttributes()) cut(attribute, scalpVertices, vertices);
      }
      part.setExtras({ paintedCorners: scalpIndices, ...extras });
    }
  }
}

function cardRows(value: unknown): value is number[][] {
  return Array.isArray(value) && value.length > 0 && value.length % VERTICES_PER_CARD === 0 && value.every((row: unknown): boolean =>
    Array.isArray(row) && row.length === 18 && row.every(Number.isFinite));
}

export function onStrip(strip: LockStrip, side: number, along: number): [number, number] {
  const edge: readonly [number, number] | undefined = strip.edges[Math.round(along * (strip.edges.length - 1))];
  if (edge === undefined) throw new Error('Hair card runs past its strip');
  return [edge[0] + (edge[1] - edge[0]) * (side + 1) / 2, strip.top + (strip.bottom - strip.top) * along];
}

function painted(rows: readonly number[][], strips: readonly LockStrip[], first: number): number[][] {
  return rows.map((row: number[], index: number): number[] => {
    const strip: LockStrip | undefined = strips[(first + Math.floor(index / VERTICES_PER_CARD)) % strips.length];
    if (strip === undefined) throw new Error('No long lock to paint a hair card with');
    return [...row.slice(0, 3), ...onStrip(strip, row[3] ?? 0, row[4] ?? 0), ...row.slice(5)];
  });
}

function append(part: Primitive, rows: number[][]): void {
  const positions: Accessor = required(part.getAttribute('POSITION'));
  const indices: Accessor = required(part.getIndices());
  const joints: Accessor = required(part.getAttribute('JOINTS_0'));
  const weights: Accessor = required(part.getAttribute('WEIGHTS_0'));
  const start: number = positions.getCount();
  let cursor: number = indices.getCount();
  part.setExtras({ ...part.getExtras(), scalpVertices: start, scalpIndices: cursor });
  resizeHair(part, start + rows.length, cursor + rows.length / VERTICES_PER_CARD * TRIANGLES_PER_CARD * 3);
  for (const [offset, row] of rows.entries()) {
    const index: number = start + offset;
    positions.setElement(index, row.slice(0, 3));
    required(part.getAttribute('TEXCOORD_0')).setElement(index, row.slice(3, 5));
    required(part.getAttribute('NORMAL')).setElement(index, row.slice(5, 8));
    required(part.getAttribute('TANGENT')).setElement(index, row.slice(8, 12));
    const influence = new Map<number, number>();
    const triangle: number[] = row.slice(12, 15);
    const bary: number[] = row.slice(15).map((v: number): number => Math.max(0, v));
    const sum: number = bary.reduce((a: number, b: number): number => a + b, 0);
    if (Math.abs(sum - 1) > 0.001) throw new Error('Invalid hair projection');
    for (const [corner, vertex] of triangle.entries()) {
      if (!Number.isInteger(vertex) || vertex < 0 || vertex >= start) throw new Error('Invalid hair triangle');
      const blend: number = (bary[corner] ?? 0) / sum;
      const skin: number[] = weights.getElement(vertex, []);
      for (const [slot, joint] of joints.getElement(vertex, []).entries()) {
        influence.set(joint, (influence.get(joint) ?? 0) + blend * (skin[slot] ?? 0));
      }
      for (const target of part.listTargets()) {
        for (const attribute of target.listAttributes()) {
          const delta: number[] = attribute.getElement(vertex, []);
          const previous: number[] = corner === 0 ? [] : attribute.getElement(index, []);
          attribute.setElement(index, delta.map((v: number, k: number): number => v * blend + (previous[k] ?? 0)));
        }
      }
    }
    const packed: readonly (readonly [joint: number, weight: number])[] = packWeights(influence);
    joints.setElement(index, packed.map(([joint]: readonly [number, number]): number => joint));
    weights.setElement(index, packed.map(([, weight]: readonly [number, number]): number => weight));
    if (offset % 2 === 0 && offset % VERTICES_PER_CARD !== 0) {
      for (const step of CARD_WEAVE) indices.setScalar(cursor++, index + step);
    }
  }
}

export function bakeMageCards(document: Document, folder: string): void {
  const source: Record<string, Scalp> = {};
  const parts = new Map<string, Primitive>();
  const meshes: Mesh[] = document.getRoot().listMeshes().filter((mesh: Mesh): boolean => mesh.getName() === 'hair' || mesh.getName() === 'hair_crown');
  const strips: readonly LockStrip[] = longLockStrips(meshes);
  for (const name of ['hair', 'hair_crown']) {
    const part: Primitive | undefined = document.getRoot().listMeshes().find((mesh: Mesh): boolean => mesh.getName() === name)?.listPrimitives()[0];
    if (part === undefined) throw new Error('Missing ' + name);
    const positions: Accessor = required(part.getAttribute('POSITION'));
    const indices: Accessor = required(part.getIndices());
    source[name] = {
      positions: Array.from({ length: positions.getCount() }, (_: unknown, i: number): number[] => positions.getElement(i, [])),
      indices: Array.from({ length: paintedCorners(part) }, (_: unknown, i: number): number => indices.getScalar(i)),
    };
    parts.set(name, part);
  }
  const path: string = join(folder, 'groom.json');
  writeFileSync(path, JSON.stringify(source));
  execFileSync(process.env['BLENDER'] ?? 'blender', ['--background', '--factory-startup', '--threads', '1', '--python-exit-code', '1', '--python', 'blender/mage_cards.py', '--', path], { stdio: 'inherit' });
  const result: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof result !== 'object' || result === null) throw new Error('Missing hair bake');
  let triangles: number = 0;
  let cards: number = 0;
  for (const [name, part] of parts) {
    const rows: unknown = Reflect.get(result, name);
    if (!cardRows(rows)) throw new Error('Invalid card data for ' + name);
    triangles += rows.length / VERTICES_PER_CARD * TRIANGLES_PER_CARD;
    append(part, painted(rows, strips, cards));
    cards += rows.length / VERTICES_PER_CARD;
  }
  if (triangles > 2000) throw new Error('Hair card triangle budget exceeded');
}
