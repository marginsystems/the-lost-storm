import type { Document } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import type { RoundOptions, RoundReport } from './round-model.ts';
import { DEFAULT_ROUND, roundDocument } from './round-model.ts';

const USAGE = 'usage: node tools/round-models.ts <triangles> <weld metres> <from.glb> <to.glb> [<from.glb> <to.glb> ...]';

async function roundFile(io: NodeIO, from: string, to: string, options: RoundOptions): Promise<void> {
  const document: Document = await io.read(from);
  const report: RoundReport = await roundDocument(document, options);
  await io.write(to, document);
  console.log(`${to}: ${report.before} -> ${report.after} triangles, ${report.open} open edges`);
}

async function main(): Promise<void> {
  const [trianglesText, gridText, ...paths]: readonly string[] = process.argv.slice(2);
  const triangles: number = Number(trianglesText);
  const grid: number = Number(gridText);
  if (!(triangles > 0) || !(grid > 0) || paths.length === 0 || paths.length % 2 !== 0) {
    console.error(USAGE);
    process.exit(2);
  }
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const jobs: Promise<void>[] = paths.flatMap((from: string, index: number): Promise<void>[] => {
    const to: string | undefined = paths[index + 1];
    return index % 2 === 0 && to !== undefined ? [roundFile(io, from, to, { ...DEFAULT_ROUND, triangles, grid })] : [];
  });
  await Promise.all(jobs);
}

await main();
