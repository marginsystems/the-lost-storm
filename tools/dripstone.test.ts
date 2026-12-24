import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Accessor, Document } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { loadContent } from '../sim/content/content.ts';
import type { PropDef } from '../sim/content/types.ts';
import type { ReadonlyVec2 } from '../sim/math.ts';
import { must } from '../test/support.ts';
import type { Cluster, DripMesh } from './dripstone.ts';
import { CLUSTERS, dripField, dripMesh, DRIPSTONE } from './dripstone.ts';
import type { Face, Point } from './round-model.ts';

const HOLDS = { height: 0.03, outline: 0.06, body: { from: 0.05, to: 2.2 }, tip: 0.05, onShape: 0.03, triangles: 2000, bytes: 24_000 } as const;
const AS_BUILT: ReadonlyMap<string, string> = new Map<string, string>([['stalagmite_cluster_a', 'cave_stalagmite_mass_a'], ['stalagmite_cluster_b', 'lava_stalagmite_mass_b']]);
const content = loadContent();
const MESHES: ReadonlyMap<string, DripMesh> = new Map<string, DripMesh>(CLUSTERS.map((cluster: Cluster): [string, DripMesh] => [cluster.name, dripMesh(cluster)]));

function rims(faces: readonly Face[]): readonly (readonly [number, number])[] {
  const edges: Map<string, { readonly ends: readonly [number, number]; readonly turns: number }> = new Map<string, { readonly ends: readonly [number, number]; readonly turns: number }>();
  for (const face of faces) {
    face.forEach((from: number, index: number): void => {
      const to: number = must(face[(index + 1) % face.length], 'corner');
      const ends: readonly [number, number] = from < to ? [from, to] : [to, from];
      const key: string = ends.join('-');
      edges.set(key, { ends, turns: (edges.get(key)?.turns ?? 0) + (from < to ? 1 : -1) });
    });
  }
  return [...edges.values()].filter((edge): boolean => edge.turns !== 0).map((edge): readonly [number, number] => edge.ends);
}

function propOf(cluster: Cluster): PropDef {
  const def: PropDef = must(content.props.get(must(AS_BUILT.get(cluster.name), cluster.name)), cluster.name);
  assert.equal(def.scale, 1);
  assert.ok(def.model.endsWith(`/${cluster.name}.glb`));
  return def;
}

function meshOf(cluster: Cluster): DripMesh {
  return must(MESHES.get(cluster.name), cluster.name);
}

function outside(outline: readonly ReadonlyVec2[], x: number, z: number): number {
  const corner = (index: number): ReadonlyVec2 => must(outline[index % outline.length], 'corner');
  const turn: number = Math.sign(outline.reduce((sum: number, a: ReadonlyVec2, index: number): number => sum + a.x * corner(index + 1).z - corner(index + 1).x * a.z, 0));
  return Math.max(...outline.map((a: ReadonlyVec2, index: number): number => {
    const b: ReadonlyVec2 = corner(index + 1);
    return (-turn * ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x))) / Math.hypot(b.x - a.x, b.z - a.z);
  }));
}

void test('every spire stands where it stood and ends at its own height', (): void => {
  for (const cluster of CLUSTERS) {
    const field = dripField(cluster);
    for (const spire of cluster.spires) {
      assert.ok(field(spire.tipX, spire.tall - HOLDS.tip, spire.tipZ) < 0, `${cluster.name}: stone under the tip at ${spire.tall} m`);
      assert.ok(field(spire.tipX, spire.tall + HOLDS.tip, spire.tipZ) > 0, `${cluster.name}: air over the tip at ${spire.tall} m`);
    }
    const top: number = Math.max(...meshOf(cluster).points.map((point: Point): number => point[1]));
    assert.ok(Math.abs(top - propOf(cluster).height) < HOLDS.height, `${cluster.name}: ${top} m tall`);
  }
});

void test('at body height the stone stays within a few centimetres of the outline that blocks a step', (): void => {
  for (const cluster of CLUSTERS) {
    const outline: readonly ReadonlyVec2[] = must(propOf(cluster).footprints[0], 'outline');
    for (const [x, y, z] of meshOf(cluster).points) {
      if (y < HOLDS.body.from || y > HOLDS.body.to) continue;
      assert.ok(outside(outline, x, z) < HOLDS.outline, `${cluster.name}: ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});

void test('the stone has no hole, and every face looks the way its normals do', (): void => {
  for (const cluster of CLUSTERS) {
    const { points, faces, normals }: DripMesh = meshOf(cluster);
    assert.equal(rims(faces).length, 0, `${cluster.name}: every edge has stone on both sides`);
    const facing: number = faces.filter((face: Face): boolean => {
      const [a, b, c]: readonly Point[] = face.map((index: number): Point => must(points[index], 'point'));
      const normal: Point = must(normals[face[0]], 'normal');
      if (a === undefined || b === undefined || c === undefined) return false;
      const u: Point = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: Point = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      return (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] + (u[0] * v[1] - u[1] * v[0]) * normal[2] >= 0;
    }).length;
    assert.ok(facing > faces.length * 0.99, `${cluster.name}: ${facing} of ${faces.length} faces look outward`);
  }
});

void test('the shipped files are this shape, open only at the very bottom, and light to load and to draw', async (): Promise<void> => {
  await MeshoptDecoder.ready;
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  await Promise.all(CLUSTERS.map(async (cluster: Cluster): Promise<void> => {
    const bytes: Uint8Array = new Uint8Array(readFileSync(`public/${propOf(cluster).model}`));
    assert.ok(bytes.length < HOLDS.bytes, `${cluster.name}: ${bytes.length} bytes`);
    const document: Document = await io.readBinary(bytes);
    const primitive = must(document.getRoot().listMeshes()[0]?.listPrimitives()[0], 'primitive');
    const positions: Accessor = must(primitive.getAttribute('POSITION'), 'positions');
    assert.equal(primitive.getMaterial()?.getName(), 'stone');
    const indices: Accessor = must(primitive.getIndices(), 'indices');
    const faces: readonly Face[] = Array.from({ length: indices.getCount() / 3 }, (_: unknown, face: number): Face => [indices.getScalar(face * 3), indices.getScalar(face * 3 + 1), indices.getScalar(face * 3 + 2)]);
    assert.ok(faces.length <= HOLDS.triangles);
    const field = dripField(cluster);
    const at: number[] = [0, 0, 0];
    let lowest: number = 0;
    for (let index: number = 0; index < positions.getCount(); index += 1) {
      const [x = 0, y = 0, z = 0]: number[] = positions.getElement(index, at);
      lowest = Math.min(lowest, y);
      assert.ok(Math.abs(field(x, y, z)) < HOLDS.onShape, `${cluster.name}: point ${index} lies ${field(x, y, z).toFixed(3)} off the shape`);
    }
    assert.ok(Math.abs(lowest - DRIPSTONE.bottom) < HOLDS.onShape);
    const open: readonly (readonly [number, number])[] = rims(faces);
    assert.ok(open.length > 0);
    for (const end of open.flat()) {
      const y: number = must(positions.getElement(end, [0, 0, 0])[1], 'height');
      assert.ok(y < DRIPSTONE.bottom + DRIPSTONE.cell * 2, `${cluster.name}: an open edge at ${y.toFixed(2)} m`);
    }
  }));
});

void test('wherever a cluster stands its foot has broken up before the stone ends', (): void => {
  const users: PropDef[] = [...content.props.values()].filter((def: PropDef): boolean => CLUSTERS.some((cluster: Cluster): boolean => def.model.endsWith(`/${cluster.name}.glb`)));
  assert.ok(users.length >= 10);
  for (const def of users) {
    const sink: number = must(def.sink, `${def.id} has a foot that breaks up`);
    assert.ok(sink < -DRIPSTONE.bottom * def.scale, `${def.id}: gone after ${sink} m, stone for ${-DRIPSTONE.bottom * def.scale} m`);
  }
});
