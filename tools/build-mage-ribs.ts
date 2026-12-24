import type { Accessor, Document, Node, Primitive } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Vector3 } from 'three';
import { drawnIn, RIBS } from './mage-ribs.ts';
import type { Soup } from './mage-cloth-shape.ts';
import { compress, facesOf, garments, required, soupOf } from './mage-worn-parts.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  outfit: 'public/models/wear/mage/default.glb',
  mesh: 'body',
  skin: 'skin',
  top: 'Mage_Halter',
  cloth: 'outfit',
  still: 1e-5,
} as const;

function pointsOf(part: Primitive): readonly Vector3[] {
  const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
  return Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])));
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [document, outfit]: readonly [Document, Document] = await Promise.all([io.read(CONFIG.body), io.read(CONFIG.outfit)]);
  const top: Soup = soupOf(facesOf(garments(outfit, [CONFIG.top], CONFIG.cloth)));
  const node: Node = required(document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === CONFIG.mesh), CONFIG.mesh);
  let moved: number = 0;
  let most: number = 0;
  for (const part of required(node.getMesh(), CONFIG.mesh).listPrimitives().filter((candidate: Primitive): boolean => candidate.getMaterial()?.getName() === CONFIG.skin)) {
    const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
    for (const [index, at] of pointsOf(part).entries()) {
      const to: Vector3 = drawnIn(at, top);
      const by: number = to.distanceTo(at);
      if (by < CONFIG.still) continue;
      position.setElement(index, to.toArray());
      moved += 1;
      most = Math.max(most, by);
    }
  }
  if (moved > 0) {
    compress(document);
    await io.write(CONFIG.body, document);
  }
  process.stdout.write(`${moved} points of her skin between ${RIBS.low} and ${RIBS.open} drawn in, by ${(most * 1000).toFixed(1)} mm at most\n`);
}

if (import.meta.main) await main();
