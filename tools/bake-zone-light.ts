import type { Document, Material } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Color, Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, PropDef } from '../sim/content/types.ts';
import { WAKE_AMBIENCE, WAKE_ARCH } from '../src/opening/wake-reveal.ts';
import { CAMERA } from '../src/render/iso-camera.ts';
import { glimpseTurn } from '../src/render/void-glimpse.ts';
import { WAKE_BAKE } from '../src/render/wake-light-bake.ts';

type RGB = readonly [number, number, number];

interface Placement {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

interface BakeProp {
  readonly model: string;
  readonly tint: RGB;
  readonly surfaces: Readonly<Record<string, RGB>>;
}

interface BakeScene {
  readonly span: number;
  readonly pixels: number;
  readonly placements: readonly Placement[];
  readonly props: Readonly<Record<string, BakeProp>>;
  readonly sky: RGB;
  readonly key: RGB;
  readonly keyIntensity: number;
}

const RADIANS: number = Math.PI / 180;

function rgb(value: string): RGB {
  const color: Color = new Color(value);
  return [color.r, color.g, color.b];
}

export function stageMaterials(materials: readonly Material[], modelIndex: number, overrides: Readonly<Record<string, RGB>>): Readonly<Record<string, RGB>> {
  const staged: Record<string, RGB> = {};
  for (const [slot, material] of materials.entries()) {
    const name: string = `wake-${modelIndex}-${slot}`;
    const original: string = material.getName();
    const tint: RGB | undefined = Object.hasOwn(overrides, original) ? overrides[original] : undefined;
    if (tint !== undefined) staged[name] = tint;
    material.setName(name);
    material.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  }
  return staged;
}

async function stageModel(content: Content, prop: PropDef, folder: string, index: number): Promise<BakeProp> {
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const model: Document = await io.read(resolve('public', prop.model));
  const overrides: Readonly<Record<string, RGB>> = Object.fromEntries(Object.entries(prop.surfaces).map(([slot, surface]: [string, string]): [string, RGB] => [slot, rgb(content.surfaces.get(surface)?.tint ?? '#ffffff')]));
  const surfaces: Readonly<Record<string, RGB>> = stageMaterials(model.getRoot().listMaterials(), index, overrides);
  for (const texture of model.getRoot().listTextures()) texture.dispose();
  for (const extension of model.getRoot().listExtensionsUsed()) if (extension instanceof EXTMeshoptCompression || extension instanceof EXTTextureWebP) extension.dispose();
  const path: string = join(folder, `wake-${index}.glb`);
  await io.write(path, model);
  return { model: path, tint: rgb(prop.tint ?? '#ffffff'), surfaces };
}

async function exportWake(content: Content, folder: string): Promise<BakeScene> {
  const arch = content.zones.get(WAKE_BAKE.zone)?.void?.glimpses[0];
  if (arch === undefined) throw new Error('No first In-Between glimpse to bake');
  const yaw: number = glimpseTurn(CAMERA.yawDegrees, WAKE_ARCH.turn);
  const up: Vector3 = new Vector3(0, 1, 0);
  const placements: Placement[] = [];
  const models: Map<string, Promise<BakeProp>> = new Map();
  for (const [index, piece] of arch.pieces.entries()) {
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def === undefined) throw new Error(`Unknown opening ruin prop ${piece.prop}`);
    const point: Vector3 = new Vector3(piece.x, 0, piece.z).applyAxisAngle(up, yaw).multiplyScalar(WAKE_ARCH.scale);
    placements.push({ prop: def.id, x: point.x, z: point.z, yaw: yaw + piece.rotationDegrees * RADIANS, scale: WAKE_ARCH.scale * piece.scale * def.scale });
    if (!models.has(def.id)) models.set(def.id, stageModel(content, def, folder, index));
  }
  const loaded: [string, BakeProp][] = await Promise.all([...models].map(async ([id, model]): Promise<[string, BakeProp]> => [id, await model]));
  const props: Record<string, BakeProp> = Object.fromEntries(loaded);
  return { span: WAKE_BAKE.size, pixels: WAKE_BAKE.pixels, placements, props, sky: rgb(WAKE_AMBIENCE.skyColor), key: rgb(WAKE_AMBIENCE.keyColor), keyIntensity: WAKE_AMBIENCE.keyIntensity };
}

async function main(): Promise<void> {
  if (process.argv.length !== 3 || process.argv[2] !== '--wake') throw new Error('Usage: node tools/bake-zone-light.ts --wake');
  await MeshoptDecoder.ready;
  const folder: string = mkdtempSync(join(tmpdir(), 'storm-wake-bake-'));
  try {
    const manifest: string = join(folder, 'scene.json');
    writeFileSync(manifest, JSON.stringify(await exportWake(loadContent(), folder)));
    const output: string = resolve('public', WAKE_BAKE.path);
    mkdirSync(dirname(output), { recursive: true });
    const pixels: string = join(folder, 'bake.png');
    const blender: string = process.env.STORM_BLENDER ?? 'blender';
    const baked = spawnSync(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'blender/bake_zone_light.py', '--', manifest, pixels], { stdio: 'inherit' });
    if (baked.error !== undefined) throw baked.error;
    if (baked.status !== 0) throw new Error('Blender could not bake the In-Between opening');
    const encoded = spawnSync('cwebp', ['-quiet', '-lossless', '-exact', pixels, '-o', output], { stdio: 'inherit' });
    if (encoded.error !== undefined) throw encoded.error;
    if (encoded.status !== 0) throw new Error('Could not encode the In-Between lightmap');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
