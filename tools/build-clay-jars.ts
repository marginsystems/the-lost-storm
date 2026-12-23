import { Document, NodeIO } from '@gltf-transform/core';
import type { Buffer as ModelBuffer, Material, Primitive } from '@gltf-transform/core';
import type { JarMesh, JarPlan } from './clay-jar-shape.ts';
import { clayJar, SQUAT_JAR, TALL_JAR } from './clay-jar-shape.ts';

const JARS: readonly { readonly name: string; readonly out: string; readonly plan: JarPlan }[] = [
  { name: 'urn_round', out: 'public/models/cave/urn_round.glb', plan: TALL_JAR },
  { name: 'urn_square', out: 'public/models/cave/urn_square.glb', plan: SQUAT_JAR },
];

async function write(name: string, out: string, plan: JarPlan): Promise<string> {
  const mesh: JarMesh = clayJar(plan);
  const document: Document = new Document();
  const buffer: ModelBuffer = document.createBuffer();
  const material: Material = document.createMaterial('colormap').setRoughnessFactor(1).setMetallicFactor(0);
  const primitive: Primitive = document
    .createPrimitive()
    .setMaterial(material)
    .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(mesh.positions).setBuffer(buffer))
    .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(mesh.normals).setBuffer(buffer))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(mesh.indices).setBuffer(buffer));
  document.createScene().addChild(document.createNode(name).setMesh(document.createMesh(name).addPrimitive(primitive)));
  await new NodeIO().write(out, document);
  return `${out}: ${mesh.indices.length / 3} triangles`;
}

console.log((await Promise.all(JARS.map(({ name, out, plan }): Promise<string> => write(name, out, plan)))).join('\n'));
