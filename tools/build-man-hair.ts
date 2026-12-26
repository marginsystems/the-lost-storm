import { NodeIO, type Accessor, type Document, type Material, type Mesh, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Vector3 } from 'three';
import { beard, BEARDS, jawSurface } from './man-beard.ts';
import { HAIR_COVERAGE, paintHair } from './man-hair-atlas.ts';
import { installGroom } from './man-hair-groom.ts';
import { flowingHair, LONG_STYLES, settleCrown, sweptHair } from './man-swept-hair.ts';

const MODEL = {
  target: 'public/models/wear/man/hair.glb',
  quantized: /^(NORMAL|JOINTS_0|WEIGHTS_0|COLOR_0)$/,
} as const;

function piece(document: Document, name: string): Primitive {
  const part = document.getRoot().listMeshes().find((mesh: Mesh): boolean => mesh.getName() === name)?.listPrimitives()[0];
  if (part === undefined) throw new Error(`Missing ${name}`);
  return part;
}

function crop(part: Primitive): void {
  const position = part.getAttribute('POSITION');
  const uv = part.getAttribute('TEXCOORD_0');
  if (position === null || uv === null) throw new Error('Expected cropped hair');
  for (let i: number = 0; i < position.getCount(); i += 1) {
    const [x = 0, y = 0, z = 0]: number[] = position.getElement(i, []);
    uv.setElement(i, [0.065 + 0.74 * x, 0.5 + 0.13 * Math.atan2(z + 0.015, y - 1.68)]);
  }
}

async function main(): Promise<void> {
  const source: string | undefined = process.argv[2];
  if (source === undefined) throw new Error('Supply the original male hair GLB');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const hair: Document = await io.read(source);
  const body: Document = await io.read(process.argv[4] ?? 'public/models/characters/man.glb');
  const jaw = jawSurface(piece(body, 'Head'));
  for (const [name, style] of Object.entries(BEARDS)) installGroom(hair, piece(hair, name), beard(jaw, style), false);
  await Promise.all(hair.getRoot().listMaterials().map((material: Material): Promise<void> => paintHair(hair, material)));
  const atlases = new Set(hair.getRoot().listMeshes()
    .flatMap((mesh: Mesh): Primitive[] => mesh.listPrimitives())
    .filter((part: Primitive): boolean => part.getMaterial()?.getName() === 'MI_Hair_2')
    .map((part: Primitive): Accessor | null => part.getAttribute('TEXCOORD_0')));
  for (const uv of atlases) {
    if (uv === null) throw new Error('Expected hair UVs');
    for (let i: number = 0; i < uv.getCount(); i += 1) {
      const [u = 0, v = 0]: number[] = uv.getElement(i, []);
      uv.setElement(i, [u * HAIR_COVERAGE, v]);
    }
  }
  crop(piece(hair, 'Hair_Buzzed'));
  for (const name of ['Hair_SimpleParted', 'Hair_Man_SidePart', ...LONG_STYLES]) {
    const parted: boolean = name === 'Hair_SimpleParted' || name === 'Hair_Man_SidePart';
    const part = piece(hair, name);
    const position = part.getAttribute('POSITION');
    const normals = part.getAttribute('NORMAL');
    if (position === null || normals === null) throw new Error('Missing side locks');
    for (let i: number = 0; i < position.getCount(); i += 1) {
      const [x = 0, y = 0, z = 0]: number[] = position.getElement(i, []);
      if (name === 'Hair_SimpleParted' && y > 1.81) {
        const point = new Vector3(x, y, z).multiplyScalar(1000);
        const normal = new Vector3().fromArray(normals.getElement(i, []));
        settleCrown(point, normal);
        position.setElement(i, point.multiplyScalar(0.001).toArray());
        normals.setElement(i, normal.toArray());
      } else if (Math.abs(x) >= 0.064 && z >= 0 && y < 1.711) {
        position.setElement(i, [x * 0.95, 1.711 - 0.15 * (1.711 - y), z + 0.001]);
      } else if (parted && Math.abs(x) > 0.045 && z < -0.04 && y < 1.675) {
        position.setElement(i, [x, 1.675 - 0.27 * (1.675 - y), z]);
      }
    }
  }
  for (const name of LONG_STYLES) installGroom(hair, piece(hair, name), flowingHair(name), true);
  installGroom(hair, piece(hair, 'Hair_SimpleParted'), sweptHair(false), true);
  installGroom(hair, piece(hair, 'Hair_Man_SidePart'), sweptHair(true), true);
  await hair.transform(dedup(), prune({ keepLeaves: true }), quantize({ pattern: MODEL.quantized }));
  hair.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(process.argv[3] ?? MODEL.target, hair);
}

await main();
