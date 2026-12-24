import type { Buffer, Material, Primitive } from '@gltf-transform/core';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Cluster, DripMesh } from './dripstone.ts';
import { CLUSTERS, DRIPSTONE, dripMesh } from './dripstone.ts';
import type { Face, Point } from './round-model.ts';

const USAGE = 'usage: node tools/build-dripstone.ts <folder>';
const BUILD = { triangles: 2000, error: 0.02, wideNormals: 0.35, shade: [0.42, 0.4, 0.38, 1], rough: 0.9, cap: 0.02 } as const;

interface Kept {
  readonly points: readonly Point[];
  readonly normals: readonly Point[];
  readonly indices: readonly number[];
}

function thinned(mesh: DripMesh): Kept {
  const shown: readonly Face[] = mesh.faces.filter((face: Face): boolean => face.some((index: number): boolean => (mesh.points[index]?.[1] ?? 0) > DRIPSTONE.bottom + BUILD.cap));
  const [kept]: [Uint32Array, number] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(shown.flat()), Float32Array.from(mesh.points.flat()), 3, Float32Array.from(mesh.normals.flat()), 3, [BUILD.wideNormals, BUILD.wideNormals, BUILD.wideNormals], null, BUILD.triangles * 3, BUILD.error);
  const moved: Map<number, number> = new Map<number, number>();
  const indices: number[] = [...kept].map((index: number): number => {
    const known: number = moved.get(index) ?? moved.size;
    moved.set(index, known);
    return known;
  });
  const chosen = (rows: readonly Point[]): Point[] => [...moved.keys()].flatMap((index: number): Point[] => { const row: Point | undefined = rows[index]; return row === undefined ? [] : [row]; });
  return { points: chosen(mesh.points), normals: chosen(mesh.normals), indices };
}

async function write(cluster: Cluster, folder: string): Promise<void> {
  const document: Document = new Document();
  const buffer: Buffer = document.createBuffer();
  const mesh: Kept = thinned(dripMesh(cluster));
  const material: Material = document.createMaterial('stone').setBaseColorFactor([...BUILD.shade]).setRoughnessFactor(BUILD.rough).setMetallicFactor(0);
  const primitive: Primitive = document
    .createPrimitive()
    .setMaterial(material)
    .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(Float32Array.from(mesh.points.flat())).setBuffer(buffer))
    .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(Float32Array.from(mesh.normals.flat())).setBuffer(buffer))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(mesh.indices)).setBuffer(buffer));
  document.createScene(cluster.name).addChild(document.createNode('stone').setMesh(document.createMesh('stone').addPrimitive(primitive)));
  const path = `${folder}/${cluster.name}.glb`;
  await new NodeIO().write(path, document);
  console.log(`${path}: ${mesh.points.length} points, ${mesh.indices.length / 3} triangles`);
}

async function main(): Promise<void> {
  const [folder]: readonly string[] = process.argv.slice(2);
  if (folder === undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  await MeshoptSimplifier.ready;
  await Promise.all(CLUSTERS.map((cluster: Cluster): Promise<void> => write(cluster, folder)));
}

await main();
