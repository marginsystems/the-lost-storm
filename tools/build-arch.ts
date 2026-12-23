import type { Buffer, Material, Mesh } from '@gltf-transform/core';
import { Document, NodeIO } from '@gltf-transform/core';
import type { ArchStone, Dress } from './arch-stones.ts';
import { archStones } from './arch-stones.ts';
import type { StoneMesh } from './cut-stone.ts';
import { stoneMesh } from './cut-stone.ts';

const USAGE = 'usage: node tools/build-arch.ts <to.glb>';
const NAME = 'arch_ruined_broken';
const DRESSES: readonly (readonly [Dress, number])[] = [
  ['Main', 0.5],
  ['Highlights', 0.3],
];

function joined(meshes: readonly StoneMesh[]): StoneMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const mesh of meshes) {
    const start: number = positions.length / 3;
    positions.push(...mesh.positions);
    normals.push(...mesh.normals);
    indices.push(...mesh.indices.map((index: number): number => index + start));
  }
  return { positions, normals, indices };
}

async function main(): Promise<void> {
  const [to]: readonly string[] = process.argv.slice(2);
  if (to === undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  const document: Document = new Document();
  const buffer: Buffer = document.createBuffer();
  const mesh: Mesh = document.createMesh(NAME);
  const stones: readonly ArchStone[] = archStones();
  let triangles: number = 0;
  for (const [dress, shade] of DRESSES) {
    const shape: StoneMesh = joined(stones.filter((stone: ArchStone): boolean => stone.dress === dress).map((stone: ArchStone): StoneMesh => stoneMesh(stone.planes)));
    const material: Material = document.createMaterial(dress).setBaseColorFactor([shade, shade, shade, 1]).setRoughnessFactor(1).setMetallicFactor(0);
    triangles += shape.indices.length / 3;
    mesh.addPrimitive(
      document
        .createPrimitive()
        .setMaterial(material)
        .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(Float32Array.from(shape.positions)).setBuffer(buffer))
        .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(Float32Array.from(shape.normals)).setBuffer(buffer))
        .setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(shape.indices)).setBuffer(buffer)),
    );
  }
  document.createScene(NAME).addChild(document.createNode(NAME).setMesh(mesh));
  await new NodeIO().write(to, document);
  console.log(`${to}: ${stones.length} stones, ${triangles} triangles`);
}

await main();
